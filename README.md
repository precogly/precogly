# Precogly

[![Latest Release](https://img.shields.io/github/v/release/precogly/precogly)](https://github.com/precogly/precogly/releases/latest)
[![License](https://img.shields.io/github/license/precogly/precogly)](LICENSE)
[![Stars](https://img.shields.io/github/stars/precogly/precogly)](https://github.com/precogly/precogly/stargazers)
[![Clones](https://img.shields.io/badge/dynamic/json?label=Clones&query=%24.count&url=https%3A%2F%2Fraw.githubusercontent.com%2Fprecogly%2Fstats%2Fmain%2Fdata%2Fprecogly%2Fprecogly%2Fclones.json&logo=github&color=success)](https://github.com/precogly/stats)
[![Unique Cloners](https://img.shields.io/badge/dynamic/json?label=Unique%20Cloners&query=%24.uniques&url=https%3A%2F%2Fraw.githubusercontent.com%2Fprecogly%2Fstats%2Fmain%2Fdata%2Fprecogly%2Fprecogly%2Fclones.json&logo=github&color=success)](https://github.com/precogly/stats)
[![Discord](https://img.shields.io/badge/Discord-Join%20Chat-5865F2?logo=discord&logoColor=white)](https://discord.gg/uBFZGJzpYa)
[![OWASP Slack](https://img.shields.io/badge/OWASP%20Slack-%23project--precogly-4A154B)](https://owasp.slack.com/archives/C0C1HV90L5P)
![OWASP Project](https://img.shields.io/badge/OWASP-Project-blue?logo=owasp)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/precogly/precogly/badge)](https://securityscorecards.dev/viewer/?uri=github.com/precogly/precogly)

> [!IMPORTANT]
> **Precogly is now an OWASP project!** OWASP is the world's largest open-source application security community, and Precogly is proud to be part of it.

## The open-source alternative to commercial threat modeling platforms

### Quick Start

Requires Docker with the Compose plugin. On macOS and Windows, install [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Homebrew's `docker` package does not include Compose). Check with `docker compose version`.

```bash
  git clone --branch v0.4.0 https://github.com/precogly/precogly.git
  cd precogly
  docker compose up --build
```

Open http://localhost:5173 and log in with admin@precogly.dev / admin123. Two further demo accounts are seeded so roles and multi-tenancy can be exercised locally; the seed prints all three when it finishes.

### Documentation

[precogly.github.io/precogly](https://precogly.github.io/precogly/)

### Video Walkthrough

[![Precogly Walkthrough](https://img.youtube.com/vi/iSDU88X0XMw/maxresdefault.jpg)](https://www.youtube.com/watch?v=iSDU88X0XMw)

### Why Precogly?

Open-source threat modeling tools lack enterprise features. Commercial tools come with heavy price tags and vendor lock-in.

Precogly bridges this gap and democratizes threat modeling for every org in the world.

### Key Features

- Import and export CycloneDX 2.0 Threat Modeling BOM (TM-BOM) files. Every export passes the schema, and imports from other tools never fail: anything Precogly cannot store becomes a warning and is written back on export.
- A threat modeling workspace allows for team collaboration
- An advanced DFD editor (allows for nested components, typed zones, boundaries and flows, and much more)
- Use cases and abuse cases linked to threats and countermeasures, so you can analyze a system by what users do as well as by its diagram
- A risk register with ratings, owners and responses, plus tracking of overdue countermeasures
- Review and approval sign-off, with a clear flag when a model has changed since it was approved
- Community library packs with links to taxonomies like MITRE ATT&CK, CAPEC, LINDDUN, STRIDE etc. - allows your team to quickly create high quality threat models. The packs live in the [library-packs](https://github.com/precogly/library-packs) repository and import in one click from the Libraries page; a fresh install bundles three small demo packs
- An MCP server that lets AI agents like Claude use Precogly's API as you. With read access an agent sees what you can see; once you grant a client write access, its agent can also create and change what you can.

### Who is Precogly for?

- **Security architects** looking to scale threat modeling in their orgs.
- **Vibe coding security engineers** who need a well-architected CRUD foundation on which they can build their AI threat modeling assistants.
- **Threat modeling consultants and trainers** looking for a platform that supports reference images, team collaboration, and structured threat modeling programs.
- **Compliance professionals** looking to link threat modeling with security requirements coming from standards like ASVS or laws like CRA and DORA

Precogly is designed for enterprise workflows, but smaller organizations can also find value in the DFD editor, library packs, and collaborative workspace.

### How is Precogly different?

- **Compliance-aware** — Built-in traceability to DORA, CRA, ASVS, NIST CSF, SOC 2, and more. Threats can link to security taxonomies, while countermeasures map to framework requirements.
- **Structured library packs** — Not just brainstorming. Curated packs with components, threats, countermeasures, and taxonomy links (MITRE ATT&CK, CAPEC, CWE, STRIDE) give your team a structured starting point.
- **AI-agent ready architecture** — An MCP server and a clean REST API with full OpenAPI docs, designed to be a foundation for AI-powered threat modeling assistants. See [Self-hosting on AWS with remote MCP](docs/guides/self-hosting-aws.md) and [AI threat model generation](docs/guides/ai-threat-model-generation.md).
- **Pack ecosystem**: Community and official packs for AWS, Azure, GCP, banking, and compliance frameworks, in the [library-packs](https://github.com/precogly/library-packs) repository. Extend or create your own.

### Our AI Philosophy

1. **AI agents need CRUD scaffolding** — Before AI generates a single threat, the platform must let you create, store, update, and track its core objects.
2. **Ahead-of-time AI > just-in-time AI** — You can point AI at a system during threat modeling, or use it ahead of time to build curated threat libraries linked to standards. The second wins. Fewer hallucinations, more consistency.
3. **The journey of understanding is the threat model** — The value of the threat model lives in the shared comprehension that humans build along the way. That needs a common interface where humans and agents work from the same picture.

### Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS, shadcn/ui, React Flow
- **Backend:** Django 5.2, Django REST Framework, PostgreSQL 16
- **Infrastructure:** Docker, nginx (production)

### Roadmap

- **0.3: DFD Editor Features** (released July 2026)
- **0.4: MCP and AI Agents Support** (released September 2026)
- **0.5: TM-BOM Alignment and Library Packs Repository**
  - Align Precogly's data model with the CycloneDX 2.0 TM-BOM (done on `main`, not yet released; see the [changelog](docs/changelog.md))
  - Move library packs to a separate repository (done, not yet released; see [library-packs](https://github.com/precogly/library-packs))
- **0.6: Threat Modeling Program Management**
  - See threat modeling coverage and risk management progress across the organization
  - Report on risk ownership, treatment status and overdue actions by business unit, team and product
  - Align program management with the [Threat Modeling Capabilities](https://www.threatmodelingmanifesto.org/capabilities/), especially the Measurement and Program Management areas
- **0.7: Risk Management**
  - Extend the risk register to record risks from vulnerabilities and assessments, alongside those from threat modeling
  - Assign risk owners, record treatment decisions and track residual risk
  - Run risk assessments and produce reports that support compliance, including the EU CRA
- **0.8: Security Controls Management**
  - Show auditors that security controls are in place and working
  - Define verification steps and record evidence
  - Maintain control libraries at product and organization levels
  - Integrate with development and security tools, starting with GitHub and DefectDojo
  - Apply ISO/IEC 27034 concepts across applications, infrastructure and devices

See the [GitHub milestones](https://github.com/precogly/precogly/milestones) for current and upcoming release work.

### Security

To report a vulnerability, please see our [Security Policy](SECURITY.md).

### Contributing

- [Open an issue](https://github.com/precogly/precogly/issues)
- [Contribute a library pack](docs/contributing/creating-library-packs.md)
- Contribute to the codebase

If you find Precogly useful, give the project a star!

### Community

Join the conversation:

- [Discord](https://discord.gg/uBFZGJzpYa)
- [#project-precogly](https://owasp.slack.com/archives/C0C1HV90L5P) on OWASP Slack ([get an invite](https://owasp.org/slack/invite))

### Need Help? Contact the Developer

- [LinkedIn](https://www.linkedin.com/in/vikramadityanarayan/)
- [Email](mailto:vikramsnarayan@gmail.com)
- [Book a call](https://calendly.com/vikramsnarayan/30min)

### Special Thanks

A special thanks to Jeroen Verwoest for generously sharing his knowledge about threat modeling at an enterprise-scale in a compliance-heavy environment.

### License

Apache 2.0
