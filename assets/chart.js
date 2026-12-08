import { dateNumber, displayDate, measurementValue } from "./clinical.js";

const svgNS = "http://www.w3.org/2000/svg";

function svgElement(tag, attributes, content) {
  const element = document.createElementNS(svgNS, tag);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  if (content) element.textContent = content;
  return element;
}

export function trendChart(points, label) {
  const svg = svgElement("svg", { viewBox: "0 0 660 260", class: "chart", role: "img", "aria-label": label + " over time. Values are listed in the table below." });
  const dates = points.map(point => dateNumber(point.date));
  const start = dates[0];
  const end = dates.at(-1);
  const values = points.flatMap(point => [point.value, point.second].filter(Number.isFinite));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = max === min ? Math.max(Math.abs(max) * .05, 1) : (max - min) * .1;
  const low = min - padding;
  const high = max + padding;
  const x = date => 72 + (date - start) / (end - start) * 535;
  const y = value => 208 - (value - low) / (high - low) * 174;
  for (let index = 0; index <= 4; index++) {
    const value = low + (high - low) * index / 4;
    const height = y(value);
    svg.append(svgElement("line", { x1: 72, x2: 607, y1: height, y2: height, class: "axis" }),
      svgElement("text", { x: 65, y: height + 4, "text-anchor": "end" }, Number(value.toPrecision(4)).toString()));
  }
  svg.append(svgElement("text", { x: 72, y: 20 }, label + (points[0].unit ? " (" + points[0].unit + ")" : "")),
    svgElement("text", { x: 72, y: 228 }, displayDate(points[0].date)),
    svgElement("text", { x: 607, y: 228, "text-anchor": "end" }, displayDate(points.at(-1).date)),
    svgElement("text", { x: 340, y: 250, "text-anchor": "middle" }, "Measurement date"));
  const series = points[0].second === undefined ? [["value", "first"]] : [["value", "first"], ["second", "second"]];
  for (const [field, style] of series) {
    svg.append(svgElement("polyline", {
      class: "series " + style,
      points: points.map((point, index) => x(dates[index]) + "," + y(point[field])).join(" ")
    }));
    for (const [index, point] of points.entries()) {
      const circle = svgElement("circle", { cx: x(dates[index]), cy: y(point[field]), r: 4, class: "point " + style });
      circle.append(svgElement("title", {}, displayDate(point.date) + " · " + measurementValue(point)));
      svg.append(circle);
    }
  }
  return svg;
}
