<div align="center">

# Failsafe

Build personal emergency protocols for worst-case scenarios

[![Live][badge-site]][url-site]
[![HTML5][badge-html]][url-html]
[![CSS3][badge-css]][url-css]
[![JavaScript][badge-js]][url-js]
[![Claude Code][badge-claude]][url-claude]
[![License][badge-license]](LICENSE)

[badge-site]:    https://img.shields.io/badge/live_site-0063e5?style=for-the-badge&logo=googlechrome&logoColor=white
[badge-html]:    https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white
[badge-css]:     https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white
[badge-js]:      https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black
[badge-claude]:  https://img.shields.io/badge/Claude_Code-CC785C?style=for-the-badge&logo=anthropic&logoColor=white
[badge-license]: https://img.shields.io/badge/license-MIT-404040?style=for-the-badge

[url-site]:   https://failsafe.neorgon.com/
[url-html]:   #
[url-css]:    #
[url-js]:     #
[url-claude]: https://claude.ai/code

</div>

---

## Overview

Create step-by-step emergency protocols for critical life scenarios. Define action plans with contacts, trigger conditions, a resource vault for sensitive data, and priority-based execution order. Everything runs locally in the browser with AES-256 encrypted export.

**Live:** failsafe.neorgon.com

---

## Features

- **4 scenario templates** -- Stranded Abroad (Spy Mode), Coma, Death, Incapacitation with pre-built steps
- **Resource vault** -- Store sensitive data (credentials, account numbers, keys) masked until revealed
- **Trigger conditions** -- Define when a protocol activates: event-based, time-based, or manual
- **Priority tags** -- Mark steps as immediate, within 24h, within a week, or when possible
- **Encrypted export** -- AES-256-GCM via Web Crypto API, password-protected .failsafe.json files
- **Run sheet** -- Read-only view for the person carrying the plan out: call and email links, reveal and copy for vault values, done marks, visible gaps, and a print layout that leaves vault values out unless you include them
- **Link sharing** -- A password-encrypted link, or an open link without vault values. Opening a link always shows a preview before importing
- **Backup** -- One encrypted file with every protocol, restored by merging or replacing
- **Review dates** -- An overdue badge on the dashboard when a protocol is due for a check. Nothing is monitored or sent while the site is closed
- **Import/export** -- Drop-in file import with auto-detection of encrypted vs plain JSON

---

## Running locally

ES modules require an HTTP server (not `file://`):

```bash
make serve
# or
python3 -m http.server 8830
```

---

## Architecture

![Architecture](docs/architecture.svg)

```
failsafe-site/
├── index.html              # App shell
├── css/
│   └── style.css           # Tactical terminal theme
├── js/
│   ├── app.js              # Entry point
│   ├── state.js            # Shared state + localStorage
│   ├── render.js           # DOM rendering (dashboard, editor, steps)
│   ├── events.js           # Event handlers + navigation
│   ├── protocols.js        # CRUD, templates, reorder logic
│   ├── normalize.js        # Validates everything loaded or imported
│   ├── crypto.js           # AES-256-GCM encrypt/decrypt
│   ├── export.js           # File and link formats
│   ├── transfer.js         # Export, share, backup and import flows
│   ├── dialogs.js          # Native dialogs, one promise per question
│   ├── run.js              # Run sheet view
│   ├── runsheet.js         # Call links, gaps, done marks
│   ├── review.js           # Review dates, backup merge
│   └── utils.js            # Helpers (uid, toast, escHtml)
├── tests/                  # make test
├── robots.txt
├── sitemap.xml
├── CNAME
├── Makefile                # PORT = 8830
└── docs/
    ├── architecture.mmd
    └── architecture.svg
```

---

<div align="center">
<sub>Part of <a href="https://neorgon.com/">Neorgon</a></sub>
</div>
