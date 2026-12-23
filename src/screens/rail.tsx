import { useState } from "react";

import { AppWindow } from "../components/app-window";
import { LineBadge } from "../components/line-badge";
import {
  DirectionFlow,
  LineSteps,
  PrimProblem,
  TripFlow,
} from "../components/transit";
import type { LineRef } from "../components/transit";
import { LINES, MODES, lineTitle, modeName, shownCode } from "../data/lines";
import type { TransitLine } from "../data/lines";
import type { LinesReport, TrafficReport } from "../lib/api";
import { parisTime } from "../lib/clock";
import type { Language } from "../lib/language";
import { useCopy, useLanguage } from "../lib/language";
import { saveLine, savedLine } from "../lib/rail-memory";
import { useApi } from "../lib/use-api";

const COPY = {
  en: {
    allLines: "All lines",
    issues: (n: number) => `${n === 1 ? "line" : "lines"} with disruptions`,
    levels: { ok: "normal", warn: "disrupted", works: "works" },
    lineStatus: "Line status",
    noDisruptions: "No disruptions on any metro, RER, tram or Transilien line.",
    noneOn: (line: string) => `No disruptions on ${line}.`,
    notice: "Île-de-France Mobilités' message, in French",
    pickLine: "Pick a line to see its next trains.",
    sub: "The next trains on every metro, RER, tram and Transilien line, and the lines that are disrupted.",
    show: "Lines to show",
    title: "Rail",
    updated: (time: string) => `updated ${time}`,
  },
  fr: {
    allLines: "Toutes les lignes",
    issues: (n: number) => (n > 1 ? "lignes perturbées" : "ligne perturbée"),
    levels: { ok: "normal", warn: "perturbé", works: "travaux" },
    lineStatus: "État des lignes",
    noDisruptions:
      "Aucune perturbation sur les lignes de métro, RER, tram et Transilien.",
    noneOn: (line: string) => `Aucune perturbation : ${line}.`,
    notice: "Le message d’Île-de-France Mobilités",
    pickLine: "Choisissez une ligne pour voir ses prochains trains.",
    sub: "Les prochains trains sur toutes les lignes de métro, RER, tram et Transilien, et les lignes perturbées.",
    show: "Lignes à afficher",
    title: "Rail",
    updated: (time: string) => `mis à jour à ${time}`,
  },
};

const refOf = (line: TransitLine, language: Language): LineRef => ({
  badge: <LineBadge line={line} />,
  colour: line.colour,
  query: line.key,
  title: lineTitle(line, language),
});

/**
 * Pick a line, then: on the metro and the tram, its direction and the
 * stop; on the RER and Transilien, where you are going and where you
 * leave from, since not every train calls everywhere on their branches.
 */
const NextTrain = ({
  lines,
  line,
  onPick,
}: {
  lines: readonly TransitLine[];
  line: TransitLine | undefined;
  onPick: (key: string) => void;
}) => {
  const language = useLanguage();
  const t = COPY[language];
  const byTrip = line?.mode === "rer" || line?.mode === "transilien";

  // The line's step opened again from the step bar, to change it
  const [changing, setChanging] = useState(false);

  const pick = (key: string) => {
    onPick(key);
    setChanging(false);
  };

  const grid = (
    <div className="step">
      {MODES.map((mode) => (
        <div
          key={mode}
          role="group"
          aria-label={modeName(mode, language)}
          className="lines"
        >
          <span className="lines__mode">{modeName(mode, language)}</span>
          {lines
            .filter((entry) => entry.mode === mode)
            .map((entry) => (
              <button
                key={entry.key}
                type="button"
                aria-label={lineTitle(entry, language)}
                aria-pressed={entry.key === line?.key}
                className={`badge badge--${entry.mode} badge--pick`}
                style={{ background: entry.colour, color: entry.ink }}
                onClick={() => pick(entry.key)}
              >
                {shownCode(entry.code)}
              </button>
            ))}
        </div>
      ))}
    </div>
  );

  const lineStep = {
    onOpen: () => setChanging(true),
    open: changing,
    panel: grid,
  };

  return (
    <AppWindow title="next_train.exe" size="full">
      {line ? null : (
        <>
          <LineSteps />
          {grid}
          <p className="hint">{t.pickLine}</p>
        </>
      )}
      {line && byTrip ? (
        <TripFlow
          key={line.key}
          line={refOf(line, language)}
          lineStep={lineStep}
        />
      ) : null}
      {line && !byTrip ? (
        <DirectionFlow
          key={line.key}
          line={refOf(line, language)}
          lineStep={lineStep}
        />
      ) : null}
    </AppWindow>
  );
};

/**
 * The lines with something wrong right now, or works starting within the
 * day: only those. Once a line is picked, only its own, until the rider
 * asks for all of them again.
 */
const Traffic = ({
  lines,
  line: picked,
  all,
  onAll,
}: {
  lines: readonly TransitLine[];
  line: TransitLine | undefined;
  /** Every line shows, though one is picked. */
  all: boolean;
  onAll: (all: boolean) => void;
}) => {
  const { data, error } = useApi<TrafficReport>(
    "/api/transport/status",
    2 * 60_000
  );

  const language = useLanguage();
  const t = COPY[language];
  const statusOf = new Map(data?.lines.map((status) => [status.key, status]));

  const issues = lines.filter((line) => {
    const level = statusOf.get(line.key)?.level;

    return level !== undefined && level !== "ok";
  });

  const only = all ? undefined : picked;
  const shown = only ? issues.filter((line) => line.key === only.key) : issues;

  return (
    <AppWindow title="traffic_live.feed" size="full">
      <p className="window__text">
        {data ? (
          <>
            <strong>{issues.length}</strong> {t.issues(issues.length)} ·{" "}
            {t.updated(parisTime(new Date(data.updatedAt)))}
          </>
        ) : (
          t.lineStatus
        )}
      </p>
      {error && !data ? <PrimProblem error={error} /> : null}
      {data && picked ? (
        <div role="group" aria-label={t.show} className="segmented">
          <button
            type="button"
            aria-pressed={!all}
            onClick={() => onAll(false)}
          >
            {lineTitle(picked, language)}
          </button>
          <button type="button" aria-pressed={all} onClick={() => onAll(true)}>
            {t.allLines}
          </button>
        </div>
      ) : null}
      {data ? (
        <div className="feed">
          {shown.map((line) => {
            const status = statusOf.get(line.key);

            return status ? (
              <div key={line.key} className="feed__row">
                <LineBadge line={line} />
                <div className="feed__text">
                  <span className="feed__title">
                    {lineTitle(line, language)}
                  </span>
                  <span className="feed__detail">
                    {status.detail[language]}
                  </span>
                  {status.notices?.map((notice) => (
                    <div
                      key={`${notice.title}:${notice.text}`}
                      className="feed__notice"
                      lang="fr"
                    >
                      {notice.title ? (
                        <span className="feed__notice-title">
                          {notice.title}
                        </span>
                      ) : null}
                      <p className="feed__notice-text">{notice.text}</p>
                    </div>
                  ))}
                  {status.notices?.length ? (
                    <span className="feed__source">{t.notice}</span>
                  ) : null}
                </div>
                <span className={`status status--${status.level}`}>
                  {t.levels[status.level]}
                </span>
              </div>
            ) : null;
          })}
          {shown.length === 0 ? (
            <div className="feed__row">
              <span className="feed__detail">
                {only ? t.noneOn(lineTitle(only, language)) : t.noDisruptions}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </AppWindow>
  );
};

/** The next train from any stop of any metro, RER, tram or Transilien line, and the lines in trouble. */
export const RailScreen = () => {
  const { data } = useApi<LinesReport>("/api/transport/lines");
  const lines = data?.lines ?? LINES;
  const t = useCopy(COPY);

  // The line picked last in this browser, if it still runs
  const [lineKey, setLineKey] = useState(savedLine);
  const line = lines.find((entry) => entry.key === lineKey);

  // The traffic feed follows the picked line, unless all are asked for
  const [allTraffic, setAllTraffic] = useState(false);

  const pick = (key: string) => {
    setLineKey(key);
    saveLine(key);
    setAllTraffic(false);
  };

  return (
    <>
      <div className="content__head">
        <h2 className="display page__title">{t.title}</h2>
        <p className="page__sub">{t.sub}</p>
      </div>
      <NextTrain
        key={data ? "live" : "static"}
        lines={lines}
        line={line}
        onPick={pick}
      />
      <Traffic
        lines={lines}
        line={line}
        all={allTraffic}
        onAll={setAllTraffic}
      />
    </>
  );
};
