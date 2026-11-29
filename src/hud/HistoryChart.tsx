import React, { useState } from "react";
import { electionDate } from "../logic/elections";
import { historyMetricDetails, historyMetrics, type HistoryMetric, type IslandMonth } from "../logic/history";

const WIDTH = 300;
const HEIGHT = 96;
const PAD = { left: 4, right: 4, top: 8, bottom: 14 };

/**
 * One island statistic over the recorded months: a single 2px line with a hover
 * crosshair and tooltip, min/max and date labels, and a table view for every value.
 */
const HistoryChart: React.FC<{ history: IslandMonth[] }> = ({ history }) => {
  const [metric, setMetric] = useState<HistoryMetric>("population");
  const [hover, setHover] = useState<number | null>(null);
  const details = historyMetricDetails[metric];
  const values = history.map((month) => month[metric]);
  const low = Math.min(...values, metric === "net" ? 0 : Infinity);
  const high = Math.max(...values, metric === "net" ? 0 : -Infinity);
  // A flat series sits in the middle rather than on an edge.
  const flat = high === low;
  const min = flat ? low - 1 : low;
  const max = flat ? high + 1 : high;
  const span = max - min;
  const x = (index: number) => PAD.left + (history.length < 2 ? 0 : index / (history.length - 1)) * (WIDTH - PAD.left - PAD.right);
  const y = (value: number) => PAD.top + (1 - (value - min) / span) * (HEIGHT - PAD.top - PAD.bottom);
  const points = values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  const nearest = (clientX: number, rect: DOMRect) => {
    const fraction = (clientX - rect.left) / rect.width * WIDTH;
    return Math.max(0, Math.min(history.length - 1, Math.round((fraction - PAD.left) / (WIDTH - PAD.left - PAD.right) * (history.length - 1))));
  };
  const shown = hover ?? history.length - 1;

  return (
    <div className="almanac__section almanac__history" aria-label="History charts">
      <strong>History</strong>
      <div className="almanac__overlay-buttons" role="group" aria-label="Statistic">
        {historyMetrics.map((id) => <button key={id} type="button" aria-pressed={metric === id} onClick={() => { setMetric(id); setHover(null); }}>{historyMetricDetails[id].label}</button>)}
      </div>
      {history.length < 2 ? <div className="almanac__note">Charts appear after two months.</div> : <>
        <div className="almanac__chart-readout" aria-live="polite">
          <b>{details.format(values[shown])}</b> <span>{electionDate(history[shown].month)}</span>
        </div>
        <svg className="almanac__chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img"
          aria-label={`${details.label} over ${history.length} months, from ${details.format(values[0])} to ${details.format(values.at(-1)!)}`}
          onPointerMove={(event) => setHover(nearest(event.clientX, event.currentTarget.getBoundingClientRect()))}
          onPointerLeave={() => setHover(null)}>
          <line className="almanac__chart-grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(min + span / 2)} y2={y(min + span / 2)} />
          {metric === "net" && <line className="almanac__chart-zero" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} />}
          <polyline className="almanac__chart-line" points={points} />
          {hover !== null && <>
            <line className="almanac__chart-crosshair" x1={x(hover)} x2={x(hover)} y1={PAD.top - 4} y2={HEIGHT - PAD.bottom} />
            <circle className="almanac__chart-dot" cx={x(hover)} cy={y(values[hover])} r={4} />
          </>}
          <text className="almanac__chart-label" x={PAD.left} y={HEIGHT - 2}>{electionDate(history[0].month)}</text>
          <text className="almanac__chart-label" x={WIDTH - PAD.right} y={HEIGHT - 2} textAnchor="end">{electionDate(history.at(-1)!.month)}</text>
          <text className="almanac__chart-label" x={PAD.left} y={PAD.top - 1}>{flat ? "" : `max ${details.format(high)}`}</text>
        </svg>
        <details className="almanac__note">
          <summary>Table</summary>
          <table className="almanac__chart-table">
            <thead><tr><th scope="col">Month</th><th scope="col">{details.label}</th></tr></thead>
            <tbody>{history.slice().reverse().map((month) => <tr key={month.month}><th scope="row">{electionDate(month.month)}</th><td>{details.format(month[metric])}</td></tr>)}</tbody>
          </table>
        </details>
      </>}
    </div>
  );
};

export default HistoryChart;
