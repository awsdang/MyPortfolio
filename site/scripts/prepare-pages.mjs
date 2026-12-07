import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(site, "out");
const domain = (await readFile(join(site, "..", "CNAME"), "utf8")).trim();
await writeFile(join(output, "CNAME"), `${domain}\n`);
await writeFile(join(output, ".nojekyll"), "");

async function projectRoutes(dir) {
  const routes = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) routes.push(...await projectRoutes(path));
    else if (entry.name === "index.html") routes.push(dirname(path));
  }
  return routes;
}

const projects = await projectRoutes(join(output, "work"));
const redirects = new Map([
  // /cv/ itself is a real page (app/cv/page.tsx) so links to it get its own title and card
  ["cv.html", "/cv/"],
  ["recruiter.html", "/#about"],
  ["ai-skills/index.html", "/#ai-skills"],
]);
for (const dir of projects) {
  const route = relative(output, dir).split(sep).join("/");
  const id = route.split("/").at(-1);
  const target = `/${route}/`;
  redirects.set(`${route}.html`, target);
  redirects.set(`work/${id}.html`, target);
  if (route !== `work/${id}`) redirects.set(`work/${id}/index.html`, target);
}

// GitHub Pages answers /cv with cv.html and /work/x with work/x.html before it tries the
// folder, so a stub is what link previews and crawlers read for a URL without the slash:
// each one carries its target page's title and share tags, not a "Page moved" title.
async function shareTags(target) {
  const page = join(output, new URL(target, "https://example.com").pathname, "index.html");
  const html = await readFile(page, "utf8").catch(() => "");
  const title = html.match(/<title>[^<]*<\/title>/)?.[0] ?? "<title>Aws Abdulfattah</title>";
  const tags = html.match(/<meta (?:name="(?:description|twitter:[^"]+)"|property="og:[^"]+") content="[^"]*"\/>/g) ?? [];
  return [title, ...tags].join("\n");
}

for (const [path, target] of redirects) {
  const file = join(output, path);
  await mkdir(dirname(file), { recursive: true });
  // These URLs are generated only from known routes, not visitor input.
  await writeFile(file, `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
${await shareTags(target)}
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://${domain}${target}">
<meta http-equiv="refresh" content="0;url=${target}">
<script>const target=new URL(${JSON.stringify(target)},location.origin);target.search=location.search;if(!target.hash)target.hash=location.hash;location.replace(target.href);</script>
</head><body><p>This page has moved. <a href="${target}">Continue to the portfolio.</a></p></body></html>\n`);
}

// Keep downloads linked from the previous site available at their existing URLs.
await cp(join(site, "..", "cv"), join(output, "cv"), { recursive: true });
await cp(join(site, "..", "downloads"), join(output, "downloads"), { recursive: true });
// Earlier role-specific CV PDFs were retired; their URLs (sent in past applications) serve the current CV.
for (const role of ["AI_Engineer", "Engineering_Manager", "Forward_Deployed_Engineer", "Founding_Engineer", "Senior_Software_Engineer"]) {
  await cp(join(output, "cv", "Aws_Abdulfattah_CV.pdf"), join(output, "cv", `Aws_Abdulfattah__${role}.pdf`));
}
console.log(`Prepared ${projects.length} project pages and ${redirects.size} legacy redirects for ${domain}.`);
