import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";

import { describe, expect, it } from "vitest";

import type { Place, Ratings } from "../src/lib/api";
import { LIVE_PER_MINUTE, createApp } from "./app";
import { fakeJpeg } from "./fixtures/jpeg";
import { GoogleKeyRefusedError } from "./google-places";
import type { GooglePlace, GooglePlaces } from "./google-places";
import type { NewPhoto, NewPlace } from "./places";
import type { Prim, PrimLine } from "./prim";
import type { Visitor } from "./session";
import type { Storage } from "./storage";

const ORIGIN = "http://localhost:5173";
const ADMIN_ID = "00000000-0000-4000-8000-00000000000a";

/** Stands in for the account service: a cookie per visitor. */
const VISITORS = new Map<string, Visitor>([
  ["session=admin", { admin: true, id: ADMIN_ID }],
  [
    "session=friend",
    { admin: false, id: "00000000-0000-4000-8000-00000000000b" },
  ],
]);

const SESSION = "11111111-2222-4333-8444-555555555555";

const CAMBODGE: GooglePlace = {
  address: "20 Rue Alibert, 75010 Paris, France",
  area: "10th",
  cuisine: "Asian",
  lat: 48.8714,
  lon: 2.3672,
  mapsUrl: "https://maps.google.com/?cid=1",
  name: "Le Petit Cambodge",
  placeId: "ChIJ-petit-cambodge",
};

/** Stands in for Google Maps: one restaurant, one museum. */
const google: GooglePlaces = {
  details: (placeId) =>
    Promise.resolve(placeId === CAMBODGE.placeId ? CAMBODGE : null),
  search: (input) =>
    Promise.resolve(
      input.includes("petit")
        ? [
            {
              address: "Rue Alibert, Paris",
              name: CAMBODGE.name,
              placeId: CAMBODGE.placeId,
            },
          ]
        : []
    ),
};

/** A fresh app over in-memory stand-ins for the database, Garage and the APIs. */
const setUp = ({
  prim = null,
  places = google,
  mapDir = "/nowhere",
}: {
  prim?: Prim | null;
  places?: GooglePlaces;
  mapDir?: string;
} = {}) => {
  const seen = new Set<string>();
  const rows: Place[] = [];
  const objects = new Map<string, Uint8Array>();
  let next = 0;

  const storage: Storage = {
    get: (key) =>
      Promise.resolve(
        objects.has(key)
          ? new Response(new Uint8Array(objects.get(key) ?? []))
          : null
      ),
    put: (key, body) => {
      objects.set(key, body);

      return Promise.resolve();
    },
    remove: (key) => {
      objects.delete(key);

      return Promise.resolve();
    },
  };

  const app = createApp({
    appOrigin: ORIGIN,
    google: places,
    mapDir,
    newId: () =>
      `00000000-0000-4000-8000-${String((next += 1)).padStart(12, "0")}`,
    places: {
      add: ({ googlePlaceId, ...place }: NewPlace) => {
        if (seen.has(googlePlaceId)) {
          return Promise.resolve(null);
        }

        seen.add(googlePlaceId);

        const added = { ...place, id: String(rows.length + 1), photos: [] };

        rows.push(added);

        return Promise.resolve(added);
      },
      addPhoto: (photo: NewPhoto) => {
        const place = rows.find((row) => row.id === photo.placeId);

        place?.photos.push({
          height: photo.height,
          id: photo.id,
          notes: photo.notes,
          width: photo.width,
        });

        return Promise.resolve(Boolean(place));
      },
      photoExists: (id) =>
        Promise.resolve(
          rows.some((row) => row.photos.some((photo) => photo.id === id))
        ),
      rate: (id, ratings) => {
        const place = rows.find((row) => row.id === id);

        if (place) {
          place.ratings = ratings;
        }

        return Promise.resolve(Boolean(place));
      },
      read: () => Promise.resolve(rows),
      remove: (id) => {
        const at = rows.findIndex((row) => row.id === id);
        const [removed] = at === -1 ? [] : rows.splice(at, 1);

        return Promise.resolve(
          removed ? removed.photos.map((photo) => photo.id) : null
        );
      },
      removePhoto: (id) => {
        for (const row of rows) {
          const at = row.photos.findIndex((photo) => photo.id === id);

          if (at !== -1) {
            row.photos.splice(at, 1);

            return Promise.resolve(true);
          }
        }

        return Promise.resolve(false);
      },
    },
    prim,
    region: () => Promise.reject(new Error("not in these tests")),
    storage,
    velib: () => Promise.reject(new Error("not in these tests")),
    weather: () => Promise.reject(new Error("not in these tests")),
    whoIs: (cookie) =>
      Promise.resolve(VISITORS.get(cookie ?? "") ?? { admin: false, id: null }),
  });

  return { app, objects, rows };
};

const statusOf = async (request: Response | Promise<Response>) => {
  const response = await request;

  return response.status;
};

const jsonOf = async (request: Response | Promise<Response>) => {
  const response = await request;

  return response.json();
};

const asAdmin = { cookie: "session=admin", origin: ORIGIN };

/** What a test sends as JSON: the form's fields, ratings included. */
type Body = Record<string, string | Ratings>;

const post = (body: Body, headers: Record<string, string> = asAdmin) => ({
  body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...headers },
  method: "POST",
});

const put = (body: Ratings, headers: Record<string, string> = asAdmin) => ({
  body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...headers },
  method: "PUT",
});

const photoForm = (
  large: Uint8Array<ArrayBuffer>,
  thumb: Uint8Array<ArrayBuffer>
) => {
  const form = new FormData();

  form.set("large", new Blob([large], { type: "image/jpeg" }), "large.jpg");
  form.set("thumb", new Blob([thumb], { type: "image/jpeg" }), "thumb.jpg");
  form.set("notes", "  Lok  lak ");

  return form;
};

const ROQUETTE_PLACE = {
  cuisine: "Cambodian",
  placeId: CAMBODGE.placeId,
  session: SESSION,
};

describe("/api/me", () => {
  it("says who is an admin, from the account service only", async () => {
    const { app } = setUp();

    expect(
      await jsonOf(
        app.request("/api/me", { headers: { cookie: "session=admin" } })
      )
    ).toEqual({ admin: true });
    expect(
      await jsonOf(
        app.request("/api/me", { headers: { cookie: "session=friend" } })
      )
    ).toEqual({ admin: false });
    expect(await jsonOf(app.request("/api/me"))).toEqual({
      admin: false,
    });
  });
});

describe("adding and removing places", () => {
  it("lets only an admin add one, from this site's own page", async () => {
    const { app, rows } = setUp();

    expect(
      await statusOf(
        app.request("/api/places", post(ROQUETTE_PLACE, { origin: ORIGIN }))
      )
    ).toBe(403);
    expect(
      await statusOf(
        app.request(
          "/api/places",
          post(ROQUETTE_PLACE, { cookie: "session=friend", origin: ORIGIN })
        )
      )
    ).toBe(403);
    expect(
      await statusOf(
        app.request(
          "/api/places",
          post(ROQUETTE_PLACE, {
            cookie: "session=admin",
            origin: "https://minigames.irmahs.dev",
          })
        )
      )
    ).toBe(403);
    expect(rows).toEqual([]);

    const RATINGS = { food: 5, service: 4, toilet: null, value: 3 };

    const response = await app.request(
      "/api/places",
      post({ ...ROQUETTE_PLACE, ratings: RATINGS })
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      address: CAMBODGE.address,
      area: "10th",
      cuisine: "Cambodian",
      mapsUrl: CAMBODGE.mapsUrl,
      name: "Le Petit Cambodge",
      ratings: RATINGS,
    });
    expect(
      await jsonOf(app.request("/api/places", post(ROQUETTE_PLACE)))
    ).toEqual({ error: "already-added" });
  });

  it("searches Google Maps only for an admin", async () => {
    const { app } = setUp();
    const search = `/api/places/search?q=petit&session=${SESSION}`;

    expect(
      await statusOf(
        app.request(search, { headers: { cookie: "session=friend" } })
      )
    ).toBe(403);
    expect(
      await jsonOf(
        app.request(search, { headers: { cookie: "session=admin" } })
      )
    ).toEqual([
      {
        address: "Rue Alibert, Paris",
        name: "Le Petit Cambodge",
        placeId: CAMBODGE.placeId,
      },
    ]);
    expect(
      await jsonOf(
        app.request(
          `/api/places/pick?id=${CAMBODGE.placeId}&session=${SESSION}`,
          { headers: { cookie: "session=admin" } }
        )
      )
    ).toEqual({
      address: CAMBODGE.address,
      cuisine: "Asian",
      name: CAMBODGE.name,
      placeId: CAMBODGE.placeId,
    });
  });

  it("says when Google refused the key, and when Google is only down, with a 503 Cloudflare lets through", async () => {
    const search = `/api/places/search?q=petit&session=${SESSION}`;
    const admin = { headers: { cookie: "session=admin" } };

    const refused = setUp({
      places: {
        details: () => Promise.reject(new GoogleKeyRefusedError("403")),
        search: () => Promise.reject(new GoogleKeyRefusedError("403")),
      },
    });

    const down = setUp({
      places: {
        details: () => Promise.reject(new Error("500")),
        search: () => Promise.reject(new Error("500")),
      },
    });

    const answer = await refused.app.request(search, admin);

    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ error: "google-key" });
    expect(
      await jsonOf(
        refused.app.request(
          `/api/places/pick?id=${CAMBODGE.placeId}&session=${SESSION}`,
          admin
        )
      )
    ).toEqual({ error: "google-key" });
    expect(await jsonOf(down.app.request(search, admin))).toEqual({
      error: "google",
    });
  });

  it("lets only an admin rate a place again, from one to five stars or none", async () => {
    const { app, rows } = setUp();
    const ratings = { food: 4, service: null, toilet: 2, value: 5 };

    await app.request("/api/places", post(ROQUETTE_PLACE));

    expect(
      await statusOf(
        app.request(
          "/api/places/1/ratings",
          put(ratings, { cookie: "session=friend", origin: ORIGIN })
        )
      )
    ).toBe(403);
    expect(
      await statusOf(
        app.request("/api/places/1/ratings", put({ ...ratings, food: 6 }))
      )
    ).toBe(400);
    expect(
      await statusOf(
        app.request("/api/places/1/ratings", put({ ...ratings, food: 2.5 }))
      )
    ).toBe(400);
    expect(
      await statusOf(app.request("/api/places/9/ratings", put(ratings)))
    ).toBe(404);
    expect(
      await jsonOf(app.request("/api/places/1/ratings", put(ratings)))
    ).toEqual(ratings);
    expect(rows[0]?.ratings).toEqual(ratings);
  });

  it("refuses a cuisine off the menu, a rating off the scale, or a place Google does not list as a restaurant", async () => {
    const { app } = setUp();

    expect(
      await statusOf(
        app.request(
          "/api/places",
          post({ ...ROQUETTE_PLACE, cuisine: "Martian" })
        )
      )
    ).toBe(400);
    expect(
      await statusOf(
        app.request(
          "/api/places",
          post({
            ...ROQUETTE_PLACE,
            ratings: { food: 0, service: null, toilet: null, value: null },
          })
        )
      )
    ).toBe(400);
    expect(
      await statusOf(
        app.request(
          "/api/places",
          post({ cuisine: "French", session: SESSION })
        )
      )
    ).toBe(400);

    const museum = await app.request(
      "/api/places",
      post({ ...ROQUETTE_PLACE, placeId: "ChIJ-the-louvre" })
    );

    expect(museum.status).toBe(422);
    expect(await museum.json()).toEqual({ error: "not-a-restaurant" });
  });

  it("takes a place's photos out of Garage with it", async () => {
    const { app, objects } = setUp();

    await app.request("/api/places", post(ROQUETTE_PLACE));
    await app.request("/api/places/1/photos", {
      body: photoForm(fakeJpeg(1600, 1200), fakeJpeg(480, 360)),
      headers: asAdmin,
      method: "POST",
    });
    expect(objects.size).toBe(2);

    expect(
      await statusOf(
        app.request("/api/places/1", {
          headers: { cookie: "session=friend", origin: ORIGIN },
          method: "DELETE",
        })
      )
    ).toBe(403);
    expect(
      await statusOf(
        app.request("/api/places/1", {
          headers: asAdmin,
          method: "DELETE",
        })
      )
    ).toBe(204);
    expect(objects.size).toBe(0);
    expect(
      await statusOf(
        app.request("/api/places/1", {
          headers: asAdmin,
          method: "DELETE",
        })
      )
    ).toBe(404);
  });
});

describe("photos", () => {
  it("stores an admin's photo in Garage and serves it to anyone, cached for good", async () => {
    const { app, objects } = setUp();

    await app.request("/api/places", post(ROQUETTE_PLACE));

    const response = await app.request("/api/places/1/photos", {
      body: photoForm(fakeJpeg(1600, 1200), fakeJpeg(480, 360)),
      headers: asAdmin,
      method: "POST",
    });

    const photo = await response.json();

    expect(response.status).toBe(201);
    expect(photo).toEqual({
      height: 1200,
      id: "00000000-0000-4000-8000-000000000001",
      notes: "Lok lak",
      width: 1600,
    });
    expect([...objects.keys()]).toEqual([
      "photos/00000000-0000-4000-8000-000000000001/large.jpg",
      "photos/00000000-0000-4000-8000-000000000001/thumb.jpg",
    ]);

    const image = await app.request(`/api/photos/${photo.id}/thumb`);

    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/jpeg");
    expect(image.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(
      fakeJpeg(480, 360)
    );
    expect(
      await statusOf(app.request(`/api/photos/${photo.id}/original`))
    ).toBe(404);
  });

  it("refuses photos from anyone but an admin, and anything that is not a JPEG of the right size", async () => {
    const { app, objects } = setUp();

    await app.request("/api/places", post(ROQUETTE_PLACE));

    const send = (form: FormData, headers = asAdmin) =>
      app.request("/api/places/1/photos", {
        body: form,
        headers,
        method: "POST",
      });

    expect(
      await statusOf(
        send(photoForm(fakeJpeg(1600, 1200), fakeJpeg(480, 360)), {
          cookie: "session=friend",
          origin: ORIGIN,
        })
      )
    ).toBe(403);
    expect(
      await statusOf(
        send(photoForm(new Uint8Array([1, 2, 3]), fakeJpeg(480, 360)))
      )
    ).toBe(400);
    expect(
      await statusOf(send(photoForm(fakeJpeg(4000, 3000), fakeJpeg(480, 360))))
    ).toBe(400);
    expect(
      await statusOf(
        send(photoForm(fakeJpeg(1600, 1200), fakeJpeg(1600, 1200)))
      )
    ).toBe(400);
    expect(objects.size).toBe(0);

    const elsewhere = await app.request("/api/places/9/photos", {
      body: photoForm(fakeJpeg(1600, 1200), fakeJpeg(480, 360)),
      headers: asAdmin,
      method: "POST",
    });

    expect(elsewhere.status).toBe(404);
    expect(objects.size).toBe(0);
  });

  it("lets an admin remove a photo, files and all", async () => {
    const { app, objects } = setUp();

    await app.request("/api/places", post(ROQUETTE_PLACE));

    const { id } = await jsonOf(
      app.request("/api/places/1/photos", {
        body: photoForm(fakeJpeg(800, 600), fakeJpeg(480, 360)),
        headers: asAdmin,
        method: "POST",
      })
    );

    expect(
      await statusOf(
        app.request(`/api/photos/${id}`, {
          headers: { origin: ORIGIN },
          method: "DELETE",
        })
      )
    ).toBe(403);
    expect(
      await statusOf(
        app.request(`/api/photos/${id}`, {
          headers: asAdmin,
          method: "DELETE",
        })
      )
    ).toBe(204);
    expect(objects.size).toBe(0);
    expect(await statusOf(app.request(`/api/photos/${id}/large`))).toBe(404);
  });
});

describe("outside APIs", () => {
  it("answers 503 when one fails, since Cloudflare hides an origin's 502", async () => {
    const { app } = setUp();

    const answers = await Promise.all(
      ["/api/velib", "/api/weather", "/api/region"].map(async (path) => {
        const response = await app.request(path);

        return [response.status, await response.json()];
      })
    );

    expect(answers).toEqual([
      [503, { error: "velib" }],
      [503, { error: "weather" }],
      [503, { error: "region" }],
    ]);
  });
});

/** Sends the same request `times` times at once, and says how each was answered. */
const statusesOf = (times: number, send: () => Response | Promise<Response>) =>
  Promise.all(Array.from({ length: times }, () => statusOf(send())));

/** Every visitor comes through the same Cloudflare edge. */
const fromVisitor = (address: string) => ({
  headers: { "cf-connecting-ip": address, "x-forwarded-for": "172.70.1.1" },
});

describe("rate limits", () => {
  it("limits each visitor by Cloudflare's address, not the edge's they share", async () => {
    const { app } = setUp();
    const velib = () => app.request("/api/velib", fromVisitor("203.0.113.7"));

    expect(new Set(await statusesOf(LIVE_PER_MINUTE, velib))).toEqual(
      new Set([503])
    );
    expect(await statusOf(velib())).toBe(429);

    expect(
      await statusOf(app.request("/api/velib", fromVisitor("203.0.113.8")))
    ).toBe(503);

    const transport = await app.request(
      "/api/transport/near?lat=48.85&lon=2.35",
      fromVisitor("203.0.113.7")
    );

    expect(transport.status).toBe(429);
    expect(await transport.json()).toEqual({ error: "slow-down" });
  });

  it("limits an admin's Google lookups and photo uploads", async () => {
    const { app } = setUp();

    const pick = () =>
      app.request(
        `/api/places/pick?id=${CAMBODGE.placeId}&session=${SESSION}`,
        { headers: asAdmin }
      );

    expect(new Set(await statusesOf(60, pick))).toEqual(new Set([200]));
    expect(await statusOf(pick())).toBe(429);

    const upload = () =>
      app.request("/api/places/9/photos", {
        body: photoForm(fakeJpeg(1600, 1200), fakeJpeg(480, 360)),
        headers: asAdmin,
        method: "POST",
      });

    expect(new Set(await statusesOf(20, upload))).toEqual(new Set([404]));
    expect(await statusOf(upload())).toBe(429);
  });
});

describe("map tiles", () => {
  it("serves only the maps the app has, never a path from the request", async () => {
    const mapDir = await mkdtemp(nodePath.join(tmpdir(), "maps-"));
    await writeFile(nodePath.join(mapDir, "paris.pmtiles"), "paris");
    await writeFile(nodePath.join(mapDir, "secret.txt"), "secret");
    const { app } = setUp({ mapDir });

    const map = await app.request("/tiles/paris.pmtiles");
    expect(map.status).toBe(200);
    expect(await map.text()).toBe("paris");

    expect(await statusOf(app.request("/tiles/secret.txt"))).toBe(404);
    expect(await statusOf(app.request("/tiles/..%2Fsecret.txt"))).toBe(404);
    expect(await statusOf(app.request("/tiles/idf.pmtiles"))).toBe(404);
  });
});

describe("transport", () => {
  const METRO_1: PrimLine = {
    code: "1",
    colour: "#ffcd00",
    ink: "#000000",
    key: "metro:1",
    mode: "metro",
    prim: "line:IDFM:C01371",
    title: "Metro 1",
  };

  it("says live times are off without a PRIM key, and still lists every line", async () => {
    const { app } = setUp();

    const response = await app.request(
      "/api/transport/departures?line=metro:1&stop=stop_area:IDFM:71264"
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "no-prim-key" });

    const lines = await jsonOf(app.request("/api/transport/lines"));

    expect(lines.live).toBe(false);
    expect(lines.lines).toHaveLength(44);
  });

  const CHATELET = {
    id: "stop_area:IDFM:71264",
    lat: 48.8584,
    lon: 2.3475,
    name: "Châtelet",
  };

  const BECON = {
    id: "stop_area:IDFM:72124",
    lat: 48.9047,
    lon: 2.2689,
    name: "Bécon les Bruyères",
  };

  const BUS_72 = {
    code: "72",
    colour: "#ff1400",
    id: "line:IDFM:C01107",
    ink: "#ffffff",
    network: "La Défense - Saint Cloud",
  };

  /** Stands in for PRIM: metro 1 stops at Châtelet and Bécon, bus 72 at Châtelet. */
  const livePrim = (asked: string[] = []): Prim => ({
    busLine: (lineId) => Promise.resolve(lineId === BUS_72.id ? BUS_72 : null),
    busesNear: (lat, lon) => {
      asked.push(`near ${lat},${lon}`);

      return Promise.resolve([]);
    },
    departures: (lineId, stopId, way) => {
      asked.push(`departures ${lineId} ${stopId} ${way ?? "any"}`);

      return Promise.resolve({
        directions: [
          { towards: "La Défense", trains: [{ at: "14:31", minutes: 1 }] },
        ],
      });
    },
    directions: () =>
      Promise.resolve([
        { id: "outbound", towards: "La Défense" },
        { id: "inbound", towards: "Château de Vincennes" },
      ]),
    lines: () => Promise.resolve([METRO_1]),
    searchBuses: (query) => Promise.resolve(query === "72" ? [BUS_72] : []),
    statuses: (lines) =>
      Promise.resolve(
        lines.map((line) => ({
          detail: {
            en: "Traffic normal on the whole line",
            fr: "Trafic normal sur l’ensemble de la ligne",
          },
          key: line.key,
          level: "ok" as const,
        }))
      ),
    stops: (lineId) =>
      Promise.resolve(lineId === METRO_1.prim ? [BECON, CHATELET] : [CHATELET]),
    stopsTowards: (_lineId, way) =>
      Promise.resolve(
        way === "outbound" ? [CHATELET, BECON] : [BECON, CHATELET]
      ),
    trips: (lineId, from, to) => {
      asked.push(`trips ${lineId} ${from} ${to}`);

      return Promise.resolve([
        {
          arrives: "19:34",
          at: "19:28",
          live: true,
          minutes: 3,
          towards: "Cergy le Haut",
        },
      ]);
    },
  });

  it("asks PRIM only for a stop on that line, as PRIM lists it", async () => {
    const asked: string[] = [];
    const { app } = setUp({ prim: livePrim(asked) });

    const ask = (query: string) =>
      app.request(`/api/transport/departures?${query}`);

    expect(await statusOf(ask("line=metro:1&stop=stop_area:IDFM:71264"))).toBe(
      200
    );
    expect(
      await statusOf(
        ask("line=metro:1&stop=stop_area:IDFM:71264&direction=outbound")
      )
    ).toBe(200);
    expect(await statusOf(ask("line=metro:1&stop=stop_area:IDFM:99999"))).toBe(
      400
    );
    expect(await statusOf(ask("line=metro:2&stop=stop_area:IDFM:71264"))).toBe(
      400
    );
    expect(
      await statusOf(
        ask("line=metro:1&stop=stop_area:IDFM:71264&direction=sideways")
      )
    ).toBe(400);
    expect(asked).toEqual([
      `departures ${METRO_1.prim} stop_area:IDFM:71264 any`,
      `departures ${METRO_1.prim} stop_area:IDFM:71264 outbound`,
    ]);

    const lines = await jsonOf(app.request("/api/transport/lines"));

    expect(lines).toEqual({
      lines: [
        {
          code: "1",
          colour: "#ffcd00",
          ink: "#000000",
          key: "metro:1",
          mode: "metro",
          title: "Metro 1",
        },
      ],
      live: true,
    });

    const status = await jsonOf(app.request("/api/transport/status"));

    expect(status.lines).toEqual([
      {
        detail: {
          en: "Traffic normal on the whole line",
          fr: "Trafic normal sur l’ensemble de la ligne",
        },
        key: "metro:1",
        level: "ok",
      },
    ]);
  });

  it("gives a line's directions, and one way's stops in order", async () => {
    const { app } = setUp({ prim: livePrim() });

    expect(
      await jsonOf(app.request("/api/transport/directions?line=metro:1"))
    ).toEqual([
      { id: "outbound", towards: "La Défense" },
      { id: "inbound", towards: "Château de Vincennes" },
    ]);
    expect(
      await jsonOf(
        app.request("/api/transport/stops?line=metro:1&direction=outbound")
      )
    ).toEqual([CHATELET, BECON]);
    expect(
      await jsonOf(app.request("/api/transport/stops?line=metro:1"))
    ).toEqual([BECON, CHATELET]);
    expect(
      await statusOf(
        app.request("/api/transport/stops?line=metro:1&direction=up")
      )
    ).toBe(400);
  });

  it("finds trains from one stop to another only between two stops of the line", async () => {
    const asked: string[] = [];
    const { app } = setUp({ prim: livePrim(asked) });

    const trips = (from: string, to: string) =>
      app.request(`/api/transport/trips?line=metro:1&from=${from}&to=${to}`);

    expect(await jsonOf(trips(CHATELET.id, BECON.id))).toEqual({
      trips: [
        {
          arrives: "19:34",
          at: "19:28",
          live: true,
          minutes: 3,
          towards: "Cergy le Haut",
        },
      ],
    });
    expect(await statusOf(trips(CHATELET.id, CHATELET.id))).toBe(400);
    expect(await statusOf(trips(CHATELET.id, "stop_area:IDFM:1"))).toBe(400);
    expect(asked).toEqual([`trips ${METRO_1.prim} ${CHATELET.id} ${BECON.id}`]);
  });

  it("serves a bus line by PRIM's id once PRIM says it is a bus, and finds buses by number", async () => {
    const asked: string[] = [];
    const { app } = setUp({ prim: livePrim(asked) });

    expect(await jsonOf(app.request("/api/transport/buses?q=72"))).toEqual([
      BUS_72,
    ]);
    expect(await statusOf(app.request("/api/transport/buses?q=72;drop"))).toBe(
      400
    );
    expect(
      await statusOf(
        app.request(
          `/api/transport/departures?line=${BUS_72.id}&stop=${CHATELET.id}&direction=inbound`
        )
      )
    ).toBe(200);
    expect(
      await statusOf(
        app.request(
          `/api/transport/departures?line=line:IDFM:C99999&stop=${CHATELET.id}`
        )
      )
    ).toBe(400);
    expect(asked).toEqual([`departures ${BUS_72.id} ${CHATELET.id} inbound`]);
  });

  it("looks for buses near a point in Île-de-France only, rounded to about a hundred metres", async () => {
    const asked: string[] = [];
    const { app } = setUp({ prim: livePrim(asked) });

    expect(
      await statusOf(
        app.request("/api/transport/near?lat=48.904712&lon=2.268931")
      )
    ).toBe(200);
    expect(
      await statusOf(app.request("/api/transport/near?lat=51.5&lon=-0.12"))
    ).toBe(400);
    expect(
      await statusOf(app.request("/api/transport/near?lat=abc&lon=2.3"))
    ).toBe(400);
    expect(asked).toEqual(["near 48.905,2.269"]);
  });
});
