# All Certificates Generator

A 100% client-side static web app for quickly generating **Adobe Creative Educator CPD (Series 1 & Series 2)** and **DSAIC Student** certificates — either in bulk from an Excel/CSV sheet or via instant quick manual entry for 1–10 certificates.

## Preloaded Templates (7)

- **CPD Series 1 (Teachers — Name + School)**
  - `Series 1 — CPD-1`: NEP 2020 & SDGs in Practice (1.5 Hours)
  - `Series 1 — CPD-2`: Classroom Planning & Organization Skills (1 Hour)
  - `Series 1 — CPD-3`: Building SEL Skills in the Classroom (1.5 Hours)
- **CPD Series 2 (Teachers — Name + School)**
  - `Series 2 — CPD-1`: Creative Thinking & AI-Enabled Pedagogies (2.0 Hours)
  - `Series 2 — CPD-2`: SEL 2.0 — Digital Creativity & AI (2.0 Hours)
  - `Series 2 — CPD-3`: AI Foundations for Teachers (2.0 Hours)
- **DSAIC (Students — Name + School + Class + optional Section)**
  - `DSAIC`: Creative Activity — Certificate of Participation

## Features

- **Template Dropdown + Award Date**: Switch between all 7 preloaded templates before or after uploading Excel, and set the award date cleanly on every certificate.
- **Bulk Excel/CSV & Quick Entry**: Upload `.xlsx`, `.xls`, or `.csv` for bulk ZIP export, or switch to **Quick Entry** to create 1–2 urgent certificates with live preview and one-click single-PDF or ZIP download.
- **Smart Validation Popup**: Automatically validates required columns — if DSAIC is chosen for a sheet without a `Class` (or `School Name`) column, pops up a clear warning before generating with a one-click option to switch back to a CPD template.
- **Automatic Certificate Formatting**: Fixes ALL-CAPS/lowercase names into crisp Title Case (`TARUN KUMAR SOLANKI` → `Tarun Kumar Solanki`), preserves school acronyms (`CPWS`, `NPS`, `DPS`, `DAV`), supports Hindi/Devanagari cleanly, auto-shrinks long names, groups schools case-insensitively, numbers duplicate names (`_2`, `_3`), skips incomplete rows with exact row numbers, and includes `report.csv` in the ZIP.

## Hosting on GitHub Pages

Push `index.html`, `styles.css`, `js/`, and `assets/templates/` to a GitHub repository and enable **Settings → Pages** on the root directory.
