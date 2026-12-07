# How awsdang.com works

Notes for Aws: what the portfolio is, how it is put together, and which design patterns it uses, with the file to point at for each one. Everything here was checked against the code in `site/src`.

## The 30-second version

awsdang.com is a static website that behaves like a macOS desktop. It is built with Next.js 16, React 19, TypeScript, Tailwind CSS 4 and Motion. There is no server: Next.js exports every page as plain HTML at build time, and GitHub Actions deploys the result to GitHub Pages.

Inside the page, one central "OS" object manages every window. The dock, menu bar, Spotlight, Finder and terminal never talk to each other directly. They all ask the OS to open, focus, minimise or close a window. All the content (projects, files, folders) lives in one data tree, so Finder, Spotlight and the terminal show the same things without any copying. The terminal is a small shell written in plain TypeScript, with its own parser for pipes and redirects.

## The stack

| Part | What it does |
| --- | --- |
| Next.js 16 (App Router, `output: "export"`) | Builds every route to static HTML: `/`, `/cv/` and one page per project under `/work/` |
| React 19 + TypeScript | All the UI |
| Tailwind CSS 4 | Styling, plus the glass look in `app/globals.css` |
| Motion | Window and dock animations |
| pdf.js (`pdfjs-dist`) | Renders the CV inside the CV window |
| Google Forms | "Write to Aws" and "Report a bug" post straight to two forms |
| GitHub Actions + GitHub Pages | Type-check, build, link check, deploy |

## How a visit works

1. GitHub Pages serves a static HTML file. For `/` that is the desktop (`components/desktop/HomeScreen.tsx`). For `/work/qi-card/tasdid/` it is a pre-built project page.
2. React takes over the page. `OSProvider` (`components/os/OSProvider.tsx`) starts with no windows open.
3. Clicking a folder, a dock icon, a Spotlight result or typing `open cardy` in the terminal all end up calling the same `open()` on the OS.
4. The OS works out the window's size and position, clamps it to the screen and stacks it on top. If that window is already open, it focuses or restores it instead of opening a second one.
5. Below 768px wide the same site switches to a phone home screen with pages of widgets, and windows become full-height sheets.

## The design patterns, and where to point

### Mediator: the OS context
- **Where:** `components/os/OSProvider.tsx`, used by about 30 components through `useOS()`.
- **What it does:** every window operation goes through one object. A Finder window never knows the terminal exists. The dock only knows "ask the OS to open Finder".
- **Say it like this:** "Windows don't reference each other. They all go through one mediator that owns z-order, focus and placement, so adding a new kind of window doesn't touch the others."

### Command: window actions and terminal commands
- **Where:** the `Action` type and `reducer` in `OSProvider.tsx`. In the terminal, the `C: Record<string, Cmd>` table in `lib/shell.ts`.
- **What it does:** a window change is a small object such as `{ type: "minimize", id }` that one reducer applies. Each of the terminal's roughly 90 commands is an object with a description, usage text and a `run` function, registered in one table. `help` and `man` read their text from those same objects.
- **Say it like this:** "Every change is a command object, so the state logic lives in one place and the UI just dispatches."

### Interpreter: the terminal's shell
- **Where:** `lex()`, `glob()` and the executor in `lib/shell.ts`.
- **What it does:** it splits what you type into tokens, handles quotes, then runs pipelines (`|`), sequences (`;`), conditionals (`&&`, `||`) and redirects (`>`, `>>`), with globs and aliases (`ll` means `ls -l`).
- **Say it like this:** "The terminal has a small interpreter, so `ls | grep qi > notes.txt` actually works on the same projects Finder shows."

### Composite: one content tree
- **Where:** `data/fs.ts` (the `FsNode` type is in `data/types.ts`).
- **What it does:** folders, projects, files and apps are all nodes in one tree, and folders contain other nodes. Finder lists it, Spotlight searches it, the terminal walks it recursively, and the static build makes a page for every project in it.
- **Say it like this:** "There's one tree of content. Every view reads it, so a new project shows up everywhere at once."

### Adapter and Bridge: the shell doesn't depend on React
- **Where:** `fromNode()` and the `Host` interface in `lib/shell.ts`. `TerminalWindow.tsx` provides the `Host`.
- **What it does:** the shell is plain TypeScript. It converts the site's content tree into its own filesystem nodes (Adapter). It reaches the window system only through the `Host` interface (`open`, `close`, `setTheme`, `windows`, `ask`), which the React terminal window implements (Bridge).
- **Say it like this:** "The shell logic is independent of the UI. It talks to the window system through an interface, so the same shell could run in tests or in another front end."

### Facade: one call for the guide and one for the forms
- **Where:** `ask()` in `lib/ask.ts`, `sendForm()` in `lib/forms.ts`.
- **What it does:** the UI calls `ask(question)` and gets an answer. Today a keyword matcher answers from the site's own facts (`lib/fake-ai.ts`), because GitHub Pages has no server. `sendForm("contact", values)` hides the Google Forms ids and field names behind one typed function.
- **Say it like this:** "The guide sits behind one function, so I can swap the keyword matcher for a real model later without touching the UI."

### Observer: reacting to the browser
- **Where:** `useSyncExternalStore(subscribeResize, ...)` and the `hashchange` and `keydown` listeners in `OSProvider.tsx`.
- **What it does:** when the browser window resizes, every open window is clamped back on screen. Old links such as `/#about` and `/#cv` open the matching window. `Cmd+W` or `Ctrl+W` closes the focused window and `Cmd+K` or `Ctrl+K` opens Spotlight.

### Proxy (lazy loading): pdf.js
- **Where:** `CVWindow.tsx`, the line `lib ??= import("pdfjs-dist/...")`.
- **What it does:** the PDF library is downloaded only the first time someone opens the CV, then the same copy is reused. Visitors who never open the CV never download it.

### One window per kind
- **Where:** `open()` in `OSProvider.tsx`.
- **What it does:** each window has a fixed id (Finder windows use their folder: `finder:root`). Opening one that already exists brings it forward instead of creating a duplicate.

## Where the content lives

| You want to change | Edit |
| --- | --- |
| Folders and what's inside them | `site/src/data/fs.ts` |
| A project's page | `site/src/data/projects.generated.json` |
| Architecture-years pages (the Bin) | `site/src/data/before-code.json` |
| Name, hero lines, "Now", chapters | `site/src/data/profile.ts` |
| Achievements | `site/src/data/achievements.ts` |
| Guide answers | `site/src/lib/fake-ai.ts` |
| The CV | `cv-src/Aws_Abdulfattah_CV.html`, rendered to `site/public/cv/Aws_Abdulfattah_CV.pdf` with `cv-src/render.mjs` |

## How it ships

1. A push to `main` starts `.github/workflows/pages.yml`.
2. It installs dependencies with Node 26, runs `tsc` (type check) and `next build`.
3. `scripts/prepare-pages.mjs` adds the custom domain, 50 redirects so old portfolio URLs still work (each one carries its target page's title and share image), and the old download links.
4. `scripts/check-export.mjs` opens every exported HTML page and confirms that every local link, image, script and download exists. A broken link fails the build.
5. Only then is `site/out/` deployed to GitHub Pages.

## Questions you may get, and honest answers

- **Why no backend?** It's a portfolio. Static hosting is free, fast and has nothing to patch. The guide and the forms were designed to work without a server.
- **Is the guide AI?** Not yet. It's a keyword matcher over the site's published facts, behind an `ask()` facade, so a real model can replace it later. A model would need a small backend to keep its API key off the page.
- **Why a reducer instead of state in each window?** Windows affect each other through focus and stacking order, so their state belongs in one place. Each change is a small command that one function applies, which keeps that logic predictable.
- **What would you improve?** Unit tests for the shell. It's plain TypeScript with no React, which makes it easy to test, but there are no tests for it yet. I'd also move the guide to a real model behind the same `ask()` function.
