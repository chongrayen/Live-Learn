import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";

const execFileAsync = promisify(execFile);
const VISUAL_OUTPUT_DIR = path.resolve(process.cwd(), "generated_visuals");
const PUPPETEER_CONFIG_PATH = path.resolve(process.cwd(), "mermaid-puppeteer-config.json");

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "visual";
}

async function ensureDirectory(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function ensurePuppeteerConfig() {
  const config = {
    args: ["--no-sandbox", "--disable-setuid-sandbox"]
  };

  await fs.writeFile(PUPPETEER_CONFIG_PATH, JSON.stringify(config, null, 2), "utf8");
}

async function runMermaidCli(inputPath, outputPath) {
  const mermaidCliPath = path.resolve(
    process.cwd(),
    "node_modules",
    "@mermaid-js",
    "mermaid-cli",
    "src",
    "cli.js"
  );

  await execFileAsync(process.execPath, [
    mermaidCliPath,
    "-p",
    PUPPETEER_CONFIG_PATH,
    "-i",
    inputPath,
    "-o",
    outputPath
  ], {
    windowsHide: true
  });
}

function normalizeVisuals(visuals) {
  if (!Array.isArray(visuals)) {
    return [];
  }

  return visuals
    .map((item, index) => ({
      title: item?.title || `Visual ${index + 1}`,
      mermaid: typeof item?.mermaid === "string" ? item.mermaid.trim() : "",
      explanation: typeof item?.explanation === "string" ? item.explanation.trim() : ""
    }))
    .filter((item) => item.mermaid);
}

async function renderSingleVisual(outputDir, visual, index) {
  const fileStem = `${String(index + 1).padStart(2, "0")}-${slugify(visual.title)}`;
  const sourcePath = path.join(outputDir, `${fileStem}.mmd`);
  const pngPath = path.join(outputDir, `${fileStem}.png`);
  const jpgPath = path.join(outputDir, `${fileStem}.jpg`);
  const pdfPath = path.join(outputDir, `${fileStem}.pdf`);

  await fs.writeFile(sourcePath, visual.mermaid, "utf8");
  await runMermaidCli(sourcePath, pngPath);
  await runMermaidCli(sourcePath, pdfPath);
  await sharp(pngPath).jpeg({ quality: 92 }).toFile(jpgPath);
  await fs.unlink(pngPath).catch(() => {});

  return {
    title: visual.title,
    explanation: visual.explanation,
    jpgPath,
    pdfPath
  };
}

export async function renderVisualStudyPack(topic, visuals) {
  const normalizedVisuals = normalizeVisuals(visuals);

  if (!normalizedVisuals.length) {
    return [];
  }

  await ensureDirectory(VISUAL_OUTPUT_DIR);
  await ensurePuppeteerConfig();

  const runDir = path.join(
    VISUAL_OUTPUT_DIR,
    `${Date.now()}-${slugify(topic)}`
  );
  await ensureDirectory(runDir);

  const rendered = [];

  for (let index = 0; index < normalizedVisuals.length; index += 1) {
    rendered.push(await renderSingleVisual(runDir, normalizedVisuals[index], index));
  }

  return rendered;
}
