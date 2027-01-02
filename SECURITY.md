# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 0.6.x   | Yes                |
| < 0.6   | No, please upgrade |

## Security Model

Precogly is designed for **one organization per installation**.

- The data model keeps an organization field for possible future use. It is not a security boundary, and running several organizations in one installation is not supported.
- To keep organizations apart, such as two companies or two customers, give each its own installation with its own database.
- Inside the organization, access is controlled by org units (OUs), portfolio items and access levels. These are security boundaries, and we want to hear about ways around them. See [Roles and Permissions](docs/concepts/roles-and-permissions.md).

## Reporting a Vulnerability

If you discover a security vulnerability in Precogly, please report it responsibly.
**Do not open a public GitHub issue for security vulnerabilities.**

### How to Report

1. Email **vikramsnarayan@gmail.com** with a description of the vulnerability.
2. Include steps to reproduce the issue, affected version(s), and potential impact.
3. If possible, provide a proof of concept or relevant logs (redact sensitive data).
4. You will receive an acknowledgment within **48 hours**.

### Response Timeline

- **Acknowledgment:** Within 48 hours of report submission.
- **Initial assessment:** Within 5 business days.
- **Fix or mitigation:** Target resolution within 30 days for confirmed vulnerabilities, depending on severity and complexity.
- **Disclosure:** Coordinated with the reporter once a fix is available.

## Scope

### In Scope

- The Precogly web application and its API endpoints
- Authentication and authorization flows
- Access control inside the organization: seeing or changing something that a person's OUs, access levels or shared items do not allow
- Anything reachable without signing in that should not be
- Data handling and storage within the platform

### Out of Scope

- Issues that need more than one organization in the same installation (see [Security Model](#security-model)). If the same flaw also works inside one organization, it is in scope.
- Third-party dependencies (report these to the upstream project)
- Social engineering attacks against contributors or users
- Denial of service attacks
- Issues in environments running unsupported versions

## Safe Harbor

Precogly supports safe harbor for security researchers who:

- Act in good faith to avoid privacy violations, data destruction, and service disruption.
- Only interact with accounts you own or with explicit permission of the account holder.
- Report vulnerabilities through the process described above.
- Allow reasonable time for the issue to be resolved before any public disclosure.

We will not pursue legal action against researchers who follow this policy.

## Recognition

We appreciate the efforts of security researchers who help keep Precogly secure.
With your permission, we will acknowledge your contribution in release notes
associated with the fix. We do not currently offer a paid bug bounty program.

## Questions

For general security questions (not vulnerability reports), open a
[GitHub Discussion](https://github.com/precogly/precogly/discussions) or
reach out at vikramsnarayan@gmail.com.
