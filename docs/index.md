# Precogly

## The open-source alternative to commercial threat modeling platforms

!!! success "v0.6.0 Released"
    Precogly v0.6.0 is now available. See the [changelog](changelog.md) and [Upgrading to v0.6.0](getting-started/upgrading.md), or [download the release on GitHub](https://github.com/precogly/precogly/releases/tag/v0.6.0).

Open-source threat modeling tools lack enterprise features. Commercial tools come with heavy price tags and vendor lock-in. Precogly bridges this gap and democratizes threat modeling for every organization in the world.

<div style="text-align: center;" markdown>
  <iframe width="720" height="405" src="https://www.youtube.com/embed/iSDU88X0XMw" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
</div>

## Key Features

- Designed for one organization per installation, with a tree of OUs for people and a tree of products and systems
- An advanced diagram editor: nested components, typed zones, boundaries and flows
- Threat analysis with use cases and abuse cases, and versions that are signed
- Controls that items inherit, verified by evidence that someone else reviews
- Requirements from requirement sets, threats and tests, and verification plans for pentests
- Risks and risk assessments with approval
- Library packs with links to MITRE ATT&CK, CAPEC, CWE, STRIDE and more, from the [library-packs](https://github.com/precogly/library-packs) repository.
- CycloneDX 2.0 TM-BOM import and export
- An MCP server that lets AI agents use Precogly's API as you, with your access

## Who is Precogly for?

- **Security architects** scaling threat modeling across an organization
- **Security engineers** building AI threat modeling assistants on a solid foundation
- **Consultants and trainers** running structured programs
- **Compliance staff** linking threat modeling to standards such as ASVS, or laws such as CRA and DORA

## Quick Start

Requires Docker with the Compose plugin. On macOS and Windows, install [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Homebrew's `docker` package does not include Compose). Check with `docker compose version`. See [Installation](getting-started/installation.md#prerequisites) for details.

```bash
git clone --branch v0.6.0 https://github.com/precogly/precogly.git
cd precogly
docker compose up --build
```

Open [http://localhost](http://localhost) and create your organization. If port 80 is taken, see [Installation](getting-started/installation.md#start-precogly).

## Tech Stack

| Layer          | Technology                                          |
| -------------- | --------------------------------------------------- |
| **Frontend**   | React 19, TypeScript, Tailwind CSS, shadcn/ui, React Flow |
| **Backend**    | Django 5.2, Django REST Framework, PostgreSQL 16     |
| **Infrastructure** | Docker, nginx (production)                      |

## Next Steps

- [Installation](getting-started/installation.md): setup
- [Quickstart](getting-started/quickstart.md): a short tour
- [Organization and Portfolio](concepts/org-hierarchy.md): the core ideas
