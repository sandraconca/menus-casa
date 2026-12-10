<div align="center">

<a href="https://menu-para-dos-demo.vercel.app"><img src="public/img/logo-gordis.png" alt="Gordi's logo: a chef mouse on a red sign" width="260"></a>

# Menú para dos

**An installable web app to plan a household's weekly lunches and dinners —for one person, a couple or a whole family—, build the shopping list and send it to the Mercadona cart.**

[**Try the demo →**](https://menu-para-dos-demo.vercel.app) · [Español](README.es.md)

<a href="https://menu-para-dos-demo.vercel.app"><img src="docs/media/inicio-movil.jpg" alt="Home screen on a phone: today's meals and shortcuts to Week, Shopping, Dishes, Balance, History and Settings" width="300"></a>

</div>

> 📱 **Built for the phone.** It works in any browser, desktop included, but the design is optimised for
> everyday use on a phone: it installs like an app on the home screen, with bottom navigation and large
> touch targets. On a computer the demo shows as a centred column. The interface is in Spanish.

## What it is

Every Sunday we had to decide what to eat, make sure the week was varied and balanced, and do the
shopping. This app starts from a list of classified dishes (carbohydrate, protein, vegetables, heaviness
and effort). It generates a week that follows a set of balance rules and prepares the shopping.

- **Week:** fills the 14 slots (lunch and dinner) following 17 configurable rules. You can lock a dish,
  ask for another suggestion or mark a meal as "eating out".
- **Balance:** explains rule by rule why the week works or what is missing (fish, legumes, vegetables,
  heaviness…).
- **Dishes:** a card for each dish with ingredients and steps, filters and CSV import.
- **Shopping:** a permanent list grouped by supermarket section, with photos and prices from the Mercadona
  catalogue. Tick what goes in the trolley, copy the list as text or send it to the online store cart.
- **History:** previous weeks, what you repeat most and what you haven't had for a while.
- **AI ideas:** suggests new dishes based on your tastes, completes recipes and imports a recipe from a
  website or a TikTok video.
- **For the whole household:** everyone signs in from their own phone and data syncs in real time.

## Gallery

<table>
  <tr>
    <td><img src="docs/media/semana-movil.jpg" alt="Week: lunch and dinner for each day, a protein icon, a padlock on locked dishes and an another-suggestion button" width="200"></td>
    <td><img src="docs/media/compra-movil.jpg" alt="Shopping list by supermarket section, with checkboxes, product photos, an estimated total and Send to Mercadona and Copy list buttons" width="200"></td>
    <td><img src="docs/media/producto-movil.jpg" alt="Choosing a product: Mercadona catalogue results with photo, price per pack and per kilo, and alternatives to review" width="200"></td>
    <td><img src="docs/media/equilibrio-movil.jpg" alt="Balance: a repeated-protein warning and the fish, meat and egg rules with their counts and the dishes that count" width="200"></td>
  </tr>
</table>

## The demo

[menu-para-dos-demo.vercel.app](https://menu-para-dos-demo.vercel.app) is the same app built in demo mode:

- **No account:** you go straight in, with sample dishes, recipes, weeks and a shopping list.
- **Editable:** you can generate weeks, swap dishes or tick off the shopping. Changes are saved only in
  your browser, and "Restablecer la demo" (in Settings) starts over.
- **No external connections:** AI, recipe and video import and sending to Mercadona are visible, but
  they show "Demo: disponible conectando…" (available once connected) instead of running.

How it is built: [docs/demo.md](docs/demo.md) (in Spanish).

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Phone (PWA)"]
    UI["React + Tailwind"]
    GEN["Menu generator<br/>(pure functions)"]
  end
  subgraph Vercel
    API["Vercel Functions<br/>/api/*"]
  end
  subgraph Supabase
    DB[("Postgres + RLS")]
    RT["Realtime"]
  end
  UI --> GEN
  UI <-->|"supabase-js"| DB
  RT -->|"changes from the other phone"| UI
  UI -->|"Supabase JWT"| API
  API --> DB
  API -->|"AI"| LLM["AI provider"]
  API -->|"cart"| MER["Mercadona online store"]
```

- **The generator runs in the browser:** pure TypeScript functions, with no React or Supabase, and their
  own tests. It takes dishes, rules and history, and returns a week with its score.
- **Supabase stores each household's data.** Every table has a `household_id` and RLS policies, so each
  user can only read and write their own household's data.
- **Anything that needs secrets runs on the server:** AI and Mercadona calls go through Vercel functions
  that check the Supabase session and the household. AI calls also have a daily quota. The Mercadona session is stored encrypted (AES) and
  its key exists only on the server.
- **The Mercadona catalogue** (name, format, price and photo) is imported from a public dataset into a
  read-only table. Search queries that table and ranks the results by relevance on the phone.

## Tech stack

| Layer | Technology |
|---|---|
| Interface | React 19, TypeScript (strict), Tailwind CSS 4, React Router |
| Installable app | vite-plugin-pwa (manifest, icons, service worker) |
| Data and login | Supabase: Postgres, Auth, Row Level Security and Realtime |
| Server | Vercel Functions (Node) |
| AI | OpenAI-compatible API (currently DeepSeek) |
| Tests | Vitest (298 tests) |
| Deployment | GitHub → Vercel (Hobby plan) |

Everything runs on free plans except the AI, which is pay-per-use and has a daily limit per household.

## Challenges and decisions

- **A generator that avoids repeats and explains itself.** Each slot is filled by a weighted random pick
  among the 5 best candidates, favouring the higher scores. It makes 200 attempts and keeps the best one.
  Hard rules (no repeated dish within 10 days, main ingredient) are only relaxed when no dish fits,
  and the app says so. Soft rules have a
  weight, and the Balance screen shows how much each one adds.
- **Security without a custom backend:** RLS on all 25 tables, no default grants for `authenticated`
  (each table has its own `grant`), sign-ups closed, and numbered SQL migrations with checks.
- **Writing to the real cart without surprises:** you see a preview before sending. Sending is tied to a
  fingerprint of the cart and the list, so if anything changed between the preview and the
  confirmation, nothing is sent. It never reduces what was already in the cart, and sending twice
  duplicates nothing.
- **Several phones at once:** unique indexes in the database resolve two people creating the same week
  or list at the same time, and Realtime refreshes everyone else's screen.
- **A demo with no server:** the Supabase client gets its own `fetch` that mimics the PostgREST API in the
  browser. The demo runs exactly the same code as the real app, and the normal build contains nothing
  from the demo.
- **An original "illustrated notebook" design:** ink and watercolour icons, colours and fonts only from
  tokens, minimum 4.5:1 contrast, touch targets of at least 44 px, and animations that respect "Reduce
  motion".

## How I built it

I'm a Data Analyst in consulting (SQL · Python · Power BI), training in data engineering. I'm not a web
developer: I built this project working with an AI agent.

## Repository structure

```
src/
  generator/     menu generator: pure functions + tests
  shopping/      list and product calculations (pure, with tests)
  mercadona/     catalogue adapter and search (pure, with tests)
  pages/         screens (Home, Week, Shopping, Dishes, Settings…)
  components/    interface pieces (notebook style)
  lib/           Supabase access and screen state
  demo/          demo mode: fake Supabase and sample data
server/          Vercel functions (AI and Mercadona), bundled into api/
supabase/        numbered SQL migrations and their checks
datos/           sample dishes and recipes (CSV) and a catalogue sample
docs/            specification, design and demo notes (in Spanish)
```

## Run it yourself

1. Clone the repository and run `npm install`.
2. **Just to try it, nothing else needed:** run `npm run dev:demo` and open http://localhost:5175.
3. **For the full version:**
   1. Create a [Supabase](https://supabase.com) project and run the migrations in `supabase/migrations`
      in order.
   2. Create your household in the `households` table and add your user to `household_members`.
   3. Copy `.env.example` to `.env.local` and add your project's URL and public key.
   4. Run `npm run dev`.
4. **AI and Mercadona (optional):** they need server variables in Vercel. They are described in
   `docs/mercadona-cloud.md` and `server/_lib/ai.ts`.

`npm run test` runs the tests and `npm run build` creates the production build.

## Licence

Code released under [The Unlicense](LICENSE) (public domain). **The Gordi's logo and icons** are the
author's original artwork and are not included: they may not be reused without permission
([public/img/LICENSE.md](public/img/LICENSE.md)).

Personal project, not affiliated with Mercadona. The online store integration is experimental and uses
the user's own account.
