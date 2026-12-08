import { dateNumber, displayDate, measurementUnit, measurementValue } from "./clinical.js";

const svgNS = "http://www.w3.org/2000/svg";

function svgElement(tag, attributes, content) {
  const element = document.createElementNS(svgNS, tag);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  if (content) element.textContent = content;
  return element;
}

function axisValues(min, max) {
  const spacing = (max - min || Math.abs(min) * .1 || 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(spacing));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= spacing) || 10) * magnitude;
  const start = Math.floor(min / step) - Number(min === max);
  const end = Math.ceil(max / step) + Number(min === max);
  return Array.from({ length: end - start + 1 }, (_, index) => (start + index) * step);
}

export function trendChart(points, metric) {
  const svg = svgElement("svg", { viewBox: "0 0 660 260", class: "chart", role: "img", "aria-label": metric.label + " over time. Values are listed in the table below." });
  const dates = points.map(point => dateNumber(point.date));
  const start = dates[0];
  const end = dates.at(-1);
  const values = points.flatMap(point => [point.value, point.second].filter(Number.isFinite));
  const ticks = axisValues(Math.min(...values), Math.max(...values));
  const low = ticks[0];
  const high = ticks.at(-1);
  const x = date => 80 + (date - start) / (end - start) * 520;
  const y = value => 205 - (value - low) / (high - low) * 167;
  for (const value of ticks) {
    const height = y(value);
    svg.append(svgElement("line", { x1: 80, x2: 600, y1: height, y2: height, class: "axis" }),
      svgElement("text", { x: 70, y: height + 4, "text-anchor": "end" }, Number(value.toPrecision(6)).toString()));
  }
  const firstDate = displayDate(points[0].date);
  const lastDate = displayDate(points.at(-1).date);
  const time = date => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
  svg.append(svgElement("text", { x: 80, y: 20 }, metric.label + (points[0].unit ? " (" + measurementUnit(points[0], metric) + ")" : "")),
    svgElement("text", { x: 80, y: 228 }, firstDate === lastDate ? time(start) : firstDate),
    svgElement("text", { x: 600, y: 228, "text-anchor": "end" }, firstDate === lastDate ? time(end) : lastDate),
    svgElement("text", { x: 340, y: 250, "text-anchor": "middle" }, firstDate === lastDate ? firstDate : "Measurement date"));
  const series = points[0].second === undefined ? [["value", "first"]] : [["value", "first"], ["second", "second"]];
  for (const [field, style] of series) {
    svg.append(svgElement("polyline", {
      class: "series " + style,
      points: points.map((point, index) => x(dates[index]) + "," + y(point[field])).join(" ")
    }));
    for (const [index, point] of points.entries()) {
      const circle = svgElement("circle", { cx: x(dates[index]), cy: y(point[field]), r: 4, class: "point " + style });
      circle.append(svgElement("title", {}, displayDate(point.date) + " · " + measurementValue(point, metric)));
      svg.append(circle);
    }
  }
  const holder = document.createElement("div");
  holder.className = "chart-wrap";
  holder.append(svg);
  return holder;
}
