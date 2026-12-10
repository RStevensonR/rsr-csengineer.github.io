// Renders the CV PDF into the page with pdf.js (legacy build: also works on older
// phones and Safari versions). Each page becomes a <canvas> that fills the card's
// width; links inside the PDF (e-mail, LinkedIn, DOIs) stay clickable through an
// overlay of <a> elements positioned in percentages, so they follow any resize.

import * as pdfjsLib from "../vendor/pdfjs/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

const viewer = document.getElementById("cv-viewer");
const status = document.getElementById("cv-status");
const updated = document.getElementById("cv-updated");
const pdfUrl = viewer.dataset.pdf;

const MAX_PAGE_WIDTH = 900;   // keep in sync with .cv-page max-width in style.css
let pdfDoc = null;
let renderedWidth = 0;

function showError(message) {
  status.hidden = false;
  status.innerHTML = `${message} <a href="${pdfUrl}">Open the PDF directly</a>.`;
}

// "D:20261210123000+01'00'" -> "December 2026"
function formatPdfDate(raw) {
  const m = /^D:(\d{4})(\d{2})?/.exec(raw || "");
  if (!m) return "";
  const date = new Date(Number(m[1]), Number(m[2] || 1) - 1, 1);
  return date.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

async function addLinks(page, container) {
  const base = page.getViewport({ scale: 1 });
  const annotations = await page.getAnnotations();
  for (const a of annotations) {
    if (a.subtype !== "Link" || !a.url) continue;
    const [x1, y1] = base.convertToViewportPoint(a.rect[0], a.rect[1]);
    const [x2, y2] = base.convertToViewportPoint(a.rect[2], a.rect[3]);
    const link = document.createElement("a");
    link.className = "cv-link";
    link.href = a.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("aria-label", a.url.replace(/^mailto:/, ""));
    link.style.left = `${(Math.min(x1, x2) / base.width) * 100}%`;
    link.style.top = `${(Math.min(y1, y2) / base.height) * 100}%`;
    link.style.width = `${(Math.abs(x2 - x1) / base.width) * 100}%`;
    link.style.height = `${(Math.abs(y2 - y1) / base.height) * 100}%`;
    container.appendChild(link);
  }
}

async function renderAll() {
  const cssWidth = Math.min(viewer.clientWidth, MAX_PAGE_WIDTH);
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  renderedWidth = cssWidth;

  const pages = [];
  for (let n = 1; n <= pdfDoc.numPages; n++) {
    const page = await pdfDoc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: (cssWidth * dpr) / base.width });

    const wrap = document.createElement("div");
    wrap.className = "cv-page";
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `CV page ${n} of ${pdfDoc.numPages}`);
    wrap.appendChild(canvas);

    await page.render({ canvasContext: canvas.getContext("2d"), canvas, viewport }).promise;
    await addLinks(page, wrap);
    pages.push(wrap);
  }
  // swap all pages at once: no flicker when re-rendering after a resize
  viewer.querySelectorAll(".cv-page").forEach((el) => el.remove());
  pages.forEach((p) => viewer.appendChild(p));
  status.hidden = true;
}

async function init() {
  try {
    pdfDoc = await pdfjsLib.getDocument({ url: pdfUrl }).promise;
  } catch (err) {
    console.error(err);
    showError("The CV could not be loaded here.");
    return;
  }

  try {
    const { info } = await pdfDoc.getMetadata();
    const when = formatPdfDate(info?.ModDate || info?.CreationDate);
    if (when) updated.textContent = `Last updated: ${when}`;
  } catch { /* metadata is optional */ }

  try {
    await renderAll();
  } catch (err) {
    console.error(err);
    showError("The CV could not be displayed.");
    return;
  }

  // Re-render sharper only when the available width changes noticeably
  // (e.g. phone rotated, window enlarged); CSS scales the canvas meanwhile.
  let timer;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const w = Math.min(viewer.clientWidth, MAX_PAGE_WIDTH);
      if (Math.abs(w - renderedWidth) / renderedWidth > 0.2) renderAll();
    }, 250);
  });
}

init();
