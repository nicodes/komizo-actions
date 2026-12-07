<!-- Generated from private documentation source. Do not edit directly. Source SHA256: 8a6f90eb4a48624c99fa9b3ea087fc45da14cbf76a2bab355de6467c97cd3783 -->

# Komizo Actions

Komizo Actions publishes immutable Akros release packets and submits protected operations to Komizo hosts. Pin each reusable workflow or action to a reviewed full commit. The host checks the repository, workflow, environment and application grant independently.

## Production delivery

The application owns its build, tests and workload declaration. A read-only runner builds and tests the source, then uploads a closed `komizo-packet-<source>-<run>-<attempt>` artifact. Name the source acceptance job `Build and test delivery` and the inventory attestation job `Attest packet`.

- Public repositories attest `inventory.json` from the exact application workflow and run attempt. Private repositories use `attest-packet-private.yml` to sign the inventory with a GitHub OIDC proof bound to that inventory.
- `publish-packet.yml` admits the tested packet and uploads its verified OCI payloads. Supply the packet artifact ID, the reviewed Actions revision and the application name. Private callers also supply the attester's proof artifact ID.
- `deploy-packet.yml` consumes the publication artifact from the same attempt and checks the current protected source before authorizing host effects. Supply the protected environment, named submission key and declared health checks. Stateful applications can require an encrypted backup of the previously installed release before activation.
- `operations-packet.yml` processes authorized backup calls from the application's `ops.yml`. It retains the encrypted pair or a distinct absent or stopped result. Optional object storage uses explicitly named credentials supplied only to the upload step.

Application-owned verification can read the exact installed release from its accepted activation receipt and check the serving application independently. A green build establishes source acceptance. Host activation and live verification produce separate evidence.

## Preview environments

An application opts in with an owned `preview.yml`. `dispatch-packet-preview.yml` routes eligible requests to the protected workflow. The application validates the exact selected pull request source, then `publish-preview-packet.yml` admits and publishes the Preview packet. `preview-packet-effects.yml` submits the bounded host operation, verifies its declared HTTPS routes and reports readiness. The host policy defines the allowed application, Preview namespace, resources and expiry. The owning workflow removes the isolated instance when the pull request closes.

## Backup and recovery

Run `recovery-evidence/evidence.py` from a local checkout with an authenticated `gh` session and the `GITHUB_REPOSITORY`, `SOURCE_RUN_ID` and `SOURCE_ARTIFACT_ID` environment variables. The command verifies the immutable outer GitHub artifact digest and the closed format-2 `snapshot.cms` and `receipt.json` pair. Its report records transport verification. Metadata authentication and database restoration belong to the owning application's recovery procedure and use its private local key.

## Standalone actions

Use `connect` for a verified SSH connection, `deploy` for an authorized host submission, `run-task` for a scoped task and `health-check` for caller-owned health assertions. `notify-discord` sends the configured notification independently of deployment success or failure.

## Development

Run `mise run setup` and `mise run check` with the checked-in Akros and tool locks. The checks exercise GitHub authority, exact OCI publication, protected operations and encrypted backup transport. The Release workflow admits the exact tested `main` commit before publishing an attested source archive.
