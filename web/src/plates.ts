const ns = "http://www.w3.org/2000/svg";
const ink = "#1A1814";

const names = new Set(["star", "hairline", "register", "fist", "rule", "corner"]);

/**
 * Create an SVG element in the plate namespace and set the attributes it was
 * given.
 *
 * `name` is the SVG tag and `attrs` is the attributes to set. Returns the new
 * element. Skips an attribute whose value is undefined. Does not attach the
 * element to the page.
 */
function el(name: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS(ns, name);
  for (const key of Object.keys(attrs)) {
    const value = attrs[key];
    if (value !== undefined) {
      node.setAttribute(key, value);
    }
  }

  return node;
}

/**
 * Draw the star plate: three rings and a small star in the middle.
 *
 * `svg` is the plate picture. Returns nothing. Appends the rings and the star.
 * Does not add a caption.
 */
function drawStar(svg: SVGElement): void {
  svg.append(
    el("circle", { cx: "36", cy: "24", r: "6", fill: "none", stroke: ink, "stroke-width": "1" }),
    el("circle", { cx: "36", cy: "24", r: "12", fill: "none", stroke: ink, "stroke-width": "1" }),
    el("circle", { cx: "36", cy: "24", r: "18", fill: "none", stroke: ink, "stroke-width": "1" }),
    el("path", {
      d: "M36 14 L37.6 21.2 L45 22.4 L39.4 26.6 L41.2 34 L36 30 L30.8 34 L32.6 26.6 L27 22.4 L34.4 21.2 Z",
      fill: ink,
    }),
  );
}

/**
 * Draw a hairline rule with a short tick at each end.
 *
 * `svg` is the plate picture. Returns nothing. Appends the rule and the ticks.
 * Does not add a caption.
 */
function drawHairline(svg: SVGElement): void {
  svg.append(
    el("path", { d: "M6 24 H66", fill: "none", stroke: ink, "stroke-width": "0.6" }),
    el("path", { d: "M6 20 V28 M66 20 V28", fill: "none", stroke: ink, "stroke-width": "1" }),
  );
}

/**
 * Draw a register mark: a circle, crosshairs, and a dot at the centre.
 *
 * `svg` is the plate picture. Returns nothing. Appends the mark. Does not add
 * a caption.
 */
function drawRegister(svg: SVGElement): void {
  svg.append(
    el("circle", { cx: "36", cy: "24", r: "10", fill: "none", stroke: ink, "stroke-width": "1" }),
    el("path", { d: "M36 6 V42 M14 24 H58", fill: "none", stroke: ink, "stroke-width": "1" }),
    el("circle", { cx: "36", cy: "24", r: "1.5", fill: ink }),
  );
}

/**
 * Draw a fist pointing along a bar, the manicule that marks a place in the
 * margin.
 *
 * `svg` is the plate picture. Returns nothing. Appends the fist. Does not add
 * a caption.
 */
function drawFist(svg: SVGElement): void {
  svg.append(
    el("rect", { x: "10", y: "18", width: "22", height: "16", fill: ink }),
    el("rect", { x: "28", y: "20", width: "30", height: "6", fill: ink }),
    el("rect", { x: "14", y: "14", width: "5", height: "8", fill: ink }),
    el("rect", { x: "20", y: "12", width: "5", height: "8", fill: ink }),
    el("polygon", { points: "12,26 8,32 16,32", fill: ink }),
  );
}

/**
 * Draw a thick horizontal rule.
 *
 * `svg` is the plate picture. Returns nothing. Appends the rule. Does not add
 * a caption.
 */
function drawRule(svg: SVGElement): void {
  svg.append(el("rect", { x: "8", y: "22", width: "56", height: "4", fill: ink }));
}

/**
 * Draw the crop marks that sit at the four corners of a plate.
 *
 * `svg` is the plate picture. Returns nothing. Appends the corner marks. Does
 * not add a caption.
 */
function drawCorner(svg: SVGElement): void {
  svg.append(el("path", {
    d: "M8 18 V8 H18 M54 8 H64 V18 M8 30 V40 H18 M54 40 H64 V30",
    fill: "none",
    stroke: ink,
    "stroke-width": "1",
  }));
}

/**
 * The drawing for a named plate.
 *
 * `plate` is the plate name. Returns an SVG picture. An unknown name comes
 * back as an empty picture of the same size. The picture is hidden from
 * assistive tech because the caption carries the words. Does not attach it to
 * the page.
 */
function plateSvg(plate: string): SVGElement {
  const svg = el("svg", {
    viewBox: "0 0 72 48",
    width: "72",
    height: "48",
    "aria-hidden": "true",
    focusable: "false",
  });
  if (plate === "star") {
    drawStar(svg);
  } else if (plate === "hairline") {
    drawHairline(svg);
  } else if (plate === "register") {
    drawRegister(svg);
  } else if (plate === "fist") {
    drawFist(svg);
  } else if (plate === "rule") {
    drawRule(svg);
  } else if (plate === "corner") {
    drawCorner(svg);
  }

  return svg;
}

/**
 * Append a figure for a plate.
 *
 * `parent` is the element that receives the figure, `plate` is the plate name,
 * and `caption` is the words under it. Returns nothing. The caption is set as
 * text, including when it is empty, and the plate name is never written out as
 * HTML. An unknown plate still gets a caption, with no drawing. Appends to
 * `parent`.
 */
export function appendPlate(parent: HTMLElement, plate: string, caption: string): void {
  const figure = document.createElement("figure");
  figure.className = "plate";
  if (names.has(plate)) {
    figure.append(plateSvg(plate));
  }

  const cap = document.createElement("figcaption");
  cap.className = "caption";
  cap.textContent = caption;
  figure.append(cap);
  parent.append(figure);
}
