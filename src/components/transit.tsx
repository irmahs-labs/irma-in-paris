import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { reasonOf } from "../lib/admin";
import type { Departures, Direction, Stop, Trips } from "../lib/api";
import { nearestTo } from "../lib/geo";
import { useCopy, useLanguage } from "../lib/language";
import { saveTrip, savedTrip } from "../lib/rail-memory";
import type { SavedTrip } from "../lib/rail-memory";
import { useApi } from "../lib/use-api";
import { useLocation } from "../lib/use-location";
import { LocateButton } from "./locate-button";

const NO_KEY = "no-prim-key";
const SLOW_DOWN = "slow-down";

const COPY = {
  en: {
    arrives: (at: string) => `arrives ${at}`,
    mission: "The train's mission code",
    platform: (name: string) => `platform ${name}`,
    direction: "Direction",
    findOne: (n: number) => `Find one of ${n} stops`,
    findStop: (line: string) => `Find a stop on ${line}`,
    from: "Departure",
    goingTo: "Destination",
    line: "Line",
    steps: "Steps",
    leaves: "leaves",
    loadingStops: "Loading the stops…",
    minAt: (at: string) => `min · ${at}`,
    noKey: "Live times are off: the server has no PRIM key yet.",
    noStop: "No stop by that name.",
    noTrains: "Nothing announced from here right now.",
    noTrips:
      "No train from here calls there in the next while. Try another stop.",
    primDown: "PRIM could not be reached just now. It will try again shortly.",
    stop: "Stop",
    stopGroup: "stop",
    timetabled: "timetable",
    towards: (name: string) => `towards ${name}`,
  },
  fr: {
    arrives: (at: string) => `arrive à ${at}`,
    mission: "Le code mission du train",
    platform: (name: string) => `voie ${name}`,
    direction: "Direction",
    findOne: (n: number) => `Chercher parmi ${n} arrêts`,
    findStop: (line: string) => `Chercher un arrêt sur ${line}`,
    from: "Départ",
    goingTo: "Destination",
    line: "Ligne",
    steps: "Étapes",
    leaves: "départ",
    loadingStops: "Chargement des arrêts…",
    minAt: (at: string) => `min · ${at}`,
    noKey: "Horaires en direct coupés : le serveur n’a pas encore de clé PRIM.",
    noStop: "Aucun arrêt de ce nom.",
    noTrains: "Rien d’annoncé d’ici pour le moment.",
    noTrips:
      "Aucun train d’ici ne s’y arrête prochainement. Essayez un autre arrêt.",
    primDown: "PRIM ne répond pas pour le moment. Nouvel essai sous peu.",
    stop: "Arrêt",
    stopGroup: "arrêt",
    timetabled: "horaire prévu",
    towards: (name: string) => `vers ${name}`,
  },
};

/** A line as the transport screens pick from it: a metro, RER, tram, Transilien or bus line. */
export interface LineRef {
  /** What the server knows it by: "metro:7", or a bus line's PRIM id. */
  query: string;
  title: string;
  colour: string;
  badge: ReactNode;
}

export const PrimProblem = ({ error }: { error: string }) => {
  const t = useCopy(COPY);
  const language = useLanguage();

  // Too many asks from this visitor: the reason the admin forms give too
  if (error === SLOW_DOWN) {
    return <p className="notice">{reasonOf(error, language)}</p>;
  }

  return <p className="notice">{error === NO_KEY ? t.noKey : t.primDown}</p>;
};

/** Ignores accents and case, so "chatelet" finds "Châtelet". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** One step of a `Stepper`: its name, and once chosen, what was chosen. */
export interface StepItem {
  id: string;
  label: string;
  /** What was picked, shown under the name; a step without one is still to do. */
  value?: string;
  /** Drawn instead of the step's number once picked: the line's badge. */
  mark?: ReactNode;
  /** Opens the step again, to change what was picked. */
  onOpen?: () => void;
}

const stateOf = (open: boolean, done: boolean) => {
  if (open) {
    return "open";
  }

  return done ? "done" : "todo";
};

/** The line's step in a flow's bar, when the screen picks the line. */
const lineItem = (
  line: LineRef,
  label: string,
  lineStep: LineStep | undefined
): StepItem[] =>
  lineStep
    ? [
        {
          id: "line",
          label,
          mark: line.badge,
          onOpen: lineStep.onOpen,
          value: line.title,
        },
      ]
    : [];

/**
 * The bar of steps over a flow: one step open at a time; a step done
 * shows what was picked and opens again when pressed.
 */
export const Stepper = ({
  steps,
  open,
}: {
  steps: readonly StepItem[];
  /** The open step's id; null when every step is done. */
  open: string | null;
}) => {
  const t = useCopy(COPY);

  return (
    <ol className="stepper" aria-label={t.steps}>
      {steps.map((step, index) => {
        const isOpen = step.id === open;
        const done = !isOpen && step.value !== undefined;
        const state = stateOf(isOpen, done);

        const inner = (
          <>
            <span
              className={`stepper__mark${done && step.mark ? " stepper__mark--badge" : ""}`}
              aria-hidden="true"
            >
              {done && step.mark ? step.mark : index + 1}
            </span>
            <span className="stepper__text">
              <span className="stepper__label">{step.label}</span>
              {done ? (
                <span className="stepper__value">{step.value}</span>
              ) : null}
            </span>
          </>
        );

        return (
          <li
            key={step.id}
            className="stepper__item"
            aria-current={isOpen ? "step" : undefined}
          >
            {done && step.onOpen ? (
              <button
                type="button"
                className={`stepper__step stepper__step--${state}`}
                onClick={step.onOpen}
              >
                {inner}
              </button>
            ) : (
              <span className={`stepper__step stepper__step--${state}`}>
                {inner}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
};

/** The step bar before any line is picked: the line is the open step. */
export const LineSteps = () => {
  const t = useCopy(COPY);

  return (
    <Stepper
      steps={[
        { id: "line", label: t.line },
        { id: "to", label: t.goingTo },
        { id: "from", label: t.from },
      ]}
      open="line"
    />
  );
};

/**
 * The line step, as the rail screen hands it to a flow: the line's
 * picker, shown while the step is open, and how to open it again.
 */
export interface LineStep {
  open: boolean;
  onOpen: () => void;
  panel: ReactNode;
}

/** A line's stops to pick one from, with a search field over them. */
const StopPicker = ({
  line,
  stops,
  picked,
  onPick,
}: {
  line: LineRef;
  stops: readonly Stop[] | undefined;
  picked: Stop | null;
  onPick: (stop: Stop) => void;
}) => {
  const [filter, setFilter] = useState("");
  const t = useCopy(COPY);

  const shown = useMemo(
    () =>
      (stops ?? []).filter((stop) =>
        plain(stop.name).includes(plain(filter.trim()))
      ),
    [stops, filter]
  );

  return (
    <>
      <input
        className="field"
        type="search"
        aria-label={t.findStop(line.title)}
        placeholder={stops ? t.findOne(stops.length) : t.loadingStops}
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <div role="group" aria-label={t.stopGroup} className="stops">
        {shown.map((stop) => (
          <button
            key={stop.id}
            type="button"
            aria-pressed={stop.id === picked?.id}
            className="stop"
            onClick={() => onPick(stop)}
          >
            <span
              aria-hidden="true"
              className="stop__dot"
              style={
                stop.id === picked?.id ? { background: line.colour } : undefined
              }
            />
            {stop.name}
          </button>
        ))}
        {stops && shown.length === 0 ? (
          <p className="hint">{t.noStop}</p>
        ) : null}
      </div>
    </>
  );
};

/**
 * The "near me" button for a list of stops: once the rider's position is
 * known, the nearest stop is picked for them.
 */
const NearestStop = ({
  stops,
  onPick,
}: {
  stops: readonly Stop[] | undefined;
  onPick: (stop: Stop) => void;
}) => {
  const { ask, locating } = useLocation();

  useEffect(() => {
    if (locating.state !== "found" || !stops) {
      return;
    }

    const nearest = nearestTo(locating.point, stops);

    if (nearest) {
      onPick(nearest);
    }
    // Only when a new position comes, not each time the stops refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locating, stops]);

  return <LocateButton locating={locating} onPress={ask} />;
};

/** A step that picks a stop: "near me" first when asked for, then the list. */
const StopStep = ({
  line,
  stops,
  error,
  picked,
  nearMe = false,
  onPick,
}: {
  line: LineRef;
  stops: readonly Stop[] | undefined;
  error: string | undefined;
  picked: Stop | null;
  nearMe?: boolean;
  onPick: (stop: Stop) => void;
}) =>
  error ? (
    <PrimProblem error={error} />
  ) : (
    <div className="step">
      {nearMe ? <NearestStop stops={stops} onPick={onPick} /> : null}
      <StopPicker line={line} stops={stops} picked={picked} onPick={onPick} />
    </div>
  );

/** The next departures from a stop, by where they go, one way only when it is given. */
const Departure = ({
  line,
  stop,
  direction,
}: {
  line: LineRef;
  stop: Stop;
  direction?: Direction;
}) => {
  const query = new URLSearchParams({ line: line.query, stop: stop.id });

  if (direction) {
    query.set("direction", direction.id);
  }

  const { data, error } = useApi<Departures>(
    `/api/transport/departures?${query}`,
    30_000
  );

  const t = useCopy(COPY);

  return (
    <div className="result" aria-live="polite">
      <div className="result__head">
        {line.badge}
        <span className="result__stop">{stop.name}</span>
      </div>
      {error ? <PrimProblem error={error} /> : null}
      {data && data.directions.length === 0 ? (
        <p className="notice">{t.noTrains}</p>
      ) : null}
      {data?.directions.map((way) => (
        <div key={way.towards} className="direction">
          <span className="direction__name">→ {way.towards}</span>
          <div className="trains">
            {way.trains.map((train) => (
              <div key={`${train.at}-${train.minutes}`} className="train">
                <span className="train__min">{train.minutes}</span>
                <span className="train__at">{t.minAt(train.at)}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * Metro, tram and bus: pick the direction, then the stop on that way, in
 * the order the line runs, then see what leaves from there; one step at
 * a time, under the step bar.
 */
export const DirectionFlow = ({
  line,
  lineStep,
}: {
  line: LineRef;
  lineStep?: LineStep;
}) => {
  const [direction, setDirection] = useState<Direction | null>(null);
  const [stop, setStop] = useState<Stop | null>(null);
  const [reopened, setReopened] = useState<"direction" | "stop" | null>(null);
  const t = useCopy(COPY);

  const directions = useApi<Direction[]>(
    `/api/transport/directions?${new URLSearchParams({ line: line.query })}`
  );

  const stops = useApi<Stop[]>(
    direction
      ? `/api/transport/stops?${new URLSearchParams({ direction: direction.id, line: line.query })}`
      : null
  );

  const firstToDo = direction ? "stop" : "direction";
  const pending = direction && stop ? null : firstToDo;
  const open = lineStep?.open ? "line" : (reopened ?? pending);

  const steps: StepItem[] = [
    ...lineItem(line, t.line, lineStep),
    {
      id: "direction",
      label: t.direction,
      onOpen: () => setReopened("direction"),
      value: direction ? `→ ${direction.towards}` : undefined,
    },
    {
      id: "stop",
      label: t.stop,
      onOpen: () => setReopened("stop"),
      value: stop?.name,
    },
  ];

  return (
    <>
      <Stepper steps={steps} open={open} />
      {open === "line" ? lineStep?.panel : null}
      {open === "direction" ? (
        <div className="step">
          {directions.error ? <PrimProblem error={directions.error} /> : null}
          <div className="choices">
            {directions.data?.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="choice"
                aria-pressed={entry.id === direction?.id}
                onClick={() => {
                  if (entry.id !== direction?.id) {
                    setDirection(entry);
                    setStop(null);
                  }

                  setReopened(null);
                }}
              >
                → {entry.towards}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {open === "stop" ? (
        <StopStep
          line={line}
          stops={stops.data}
          error={stops.error}
          picked={stop}
          nearMe
          onPick={(picked) => {
            setStop(picked);
            setReopened(null);
          }}
        />
      ) : null}
      {open === null && direction && stop ? (
        <Departure line={line} stop={stop} direction={direction} />
      ) : null}
    </>
  );
};

/** The next trains from one stop that call at another. */
const TripTimes = ({
  line,
  from,
  to,
}: {
  line: LineRef;
  from: Stop;
  to: Stop;
}) => {
  const query = new URLSearchParams({
    from: from.id,
    line: line.query,
    to: to.id,
  });

  const { data, error } = useApi<Trips>(
    `/api/transport/trips?${query}`,
    30_000
  );

  const t = useCopy(COPY);

  return (
    <div className="result" aria-live="polite">
      <div className="result__head">
        {line.badge}
        <span className="result__stop">
          {from.name} → {to.name}
        </span>
      </div>
      {error ? <PrimProblem error={error} /> : null}
      {data && data.trips.length === 0 ? (
        <p className="notice">{t.noTrips}</p>
      ) : null}
      {data && data.trips.length > 0 ? (
        <div className="trips">
          {data.trips.map((trip) => (
            <div key={`${trip.at}-${trip.towards}`} className="train trip">
              <span className="train__min">{trip.minutes}</span>
              <span className="train__at">
                {t.minAt(trip.at)}
                {trip.live ? "" : ` · ${t.timetabled}`}
              </span>
              <span className="trip__arrives">{t.arrives(trip.arrives)}</span>
              <span className="trip__towards">
                {t.towards(trip.towards)}
                {trip.mission ? (
                  <>
                    {" · "}
                    <abbr className="trip__mission" title={t.mission}>
                      {trip.mission}
                    </abbr>
                  </>
                ) : null}
              </span>
              {trip.platform ? (
                <span className="trip__platform">
                  {t.platform(trip.platform)}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

/**
 * RER and Transilien: pick where you are going, then where you leave
 * from, and see only the trains that call at both, since on a line with
 * branches not every train stops everywhere; one step at a time, under
 * the step bar.
 */
export const TripFlow = ({
  line,
  lineStep,
}: {
  line: LineRef;
  lineStep?: LineStep;
}) => {
  // The last trip looked up on this line comes back, by its stops' ids
  const [trip, setTrip] = useState(() => savedTrip(line.query));
  const [reopened, setReopened] = useState<"to" | "from" | null>(null);
  const t = useCopy(COPY);

  const stops = useApi<Stop[]>(
    `/api/transport/stops?${new URLSearchParams({ line: line.query })}`
  );

  const to = stops.data?.find((stop) => stop.id === trip.to) ?? null;

  const from =
    stops.data?.find((stop) => stop.id === trip.from && stop.id !== to?.id) ??
    null;

  const choose = (next: SavedTrip) => {
    setTrip(next);
    saveTrip(line.query, next);
    setReopened(null);
  };

  const setFrom = (stop: Stop) => choose({ ...trip, from: stop.id });

  const others = useMemo(
    () => stops.data?.filter((stop) => stop.id !== to?.id),
    [stops.data, to]
  );

  const firstToDo = to ? "from" : "to";
  const pending = to && from ? null : firstToDo;
  const open = lineStep?.open ? "line" : (reopened ?? pending);

  const steps: StepItem[] = [
    ...lineItem(line, t.line, lineStep),
    {
      id: "to",
      label: t.goingTo,
      onOpen: () => setReopened("to"),
      value: to?.name,
    },
    {
      id: "from",
      label: t.from,
      onOpen: () => setReopened("from"),
      value: from?.name,
    },
  ];

  return (
    <>
      <Stepper steps={steps} open={open} />
      {open === "line" ? lineStep?.panel : null}
      {open === "to" ? (
        <StopStep
          line={line}
          stops={stops.data}
          error={stops.error}
          picked={to}
          onPick={(stop) =>
            choose({
              from: stop.id === trip.from ? null : trip.from,
              to: stop.id,
            })
          }
        />
      ) : null}
      {open === "from" ? (
        <StopStep
          line={line}
          stops={others}
          error={stops.error}
          picked={from}
          nearMe
          onPick={setFrom}
        />
      ) : null}
      {open === null && to && from ? (
        <TripTimes line={line} from={from} to={to} />
      ) : null}
    </>
  );
};
