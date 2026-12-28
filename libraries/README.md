# Packs for tests and development

This folder holds three small packs for tests and development: two demo packs and the full STRIDE taxonomy. They are not part of a normal installation. The full library of packs lives in a separate repository: [precogly/library-packs](https://github.com/precogly/library-packs). New packs and changes to full packs go there, not here.

## The three packs

```
libraries/packs/
├── taxonomies/stride-taxonomy
├── demo-requirements/demo-asvs
└── demo-component-libraries/demo-aws
```

- **stride-taxonomy.** The full STRIDE taxonomy pack, the same as in library-packs, so it is not a demo and has no Demo badge. It sits at the same path as there, `taxonomies/stride-taxonomy`. When the library also offers it, this copy is used: STRIDE is a fixed model and does not get content updates.
- **demo-asvs.** Pack slug `demo-asvs`, requirement set slug `demo-asvs-4`, display name "Demo: OWASP ASVS subset". It has 44 of the 278 OWASP ASVS 4.0.3 requirements: 33 that `demo-aws` maps to, plus 11 that nothing maps to, so there are requirements with no control.
- **demo-aws.** Pack slug `demo-aws`, name "Demo: AWS". It has 10 components (API Gateway, CloudFront, Cognito, DynamoDB, IAM, KMS, Lambda, RDS, S3, WAF), 45 threats, 58 countermeasures, links to STRIDE and the demo ASVS only (`links_to`), and two templates: "Demo: Serverless Web Application" and "Demo: SaaS Tenant Isolation".

The development stack offers these three packs under **Libraries**, and the browser tests import them. These packs are edited here, in this repository.

## Naming rules

1. STRIDE keeps its real slug because app code uses the taxonomy name `stride`.
2. The demo ASVS has its own slugs, so importing the full ASVS from the library adds a second requirement set instead of replacing the demo one.

## Item IDs match the full AWS pack

Item IDs in `demo-aws` match the full `aws` pack. Only the pack prefix differs: S3 is `demo-aws/s3` here and `aws/s3` in the full pack.

## Writing a pack

The authoring guide is in the library-packs repository: [docs/authoring-guide.md](https://github.com/precogly/library-packs/blob/main/docs/authoring-guide.md). The catalog format is in [docs/catalog-format.md](https://github.com/precogly/library-packs/blob/main/docs/catalog-format.md). To try a pack locally against this app, see [Creating library packs](../docs/contributing/creating-library-packs.md).

## Attribution

`demo-asvs` is adapted from OWASP ASVS 4.0.3, (c) 2008-2021 The OWASP Foundation, CC BY-SA 3.0.
