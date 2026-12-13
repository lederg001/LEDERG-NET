# LEDERGTUBE

LEDERGTUBE is the public video and audio catalogue inside LEDERG NET.

## Storage

- Each owner-connected GitHub fine-grained PAT provisions one dedicated **public** repository.
- Uploads are stored as GitHub Release assets, not as ordinary Git objects.
- Active repositories are selected automatically by least upload count and last-used time.
- The shared media pool supports video (MP4, WebM) and audio (MP3, M4A, AAC, OGG, OPUS, WAV, FLAC).
- Uploads are limited to 90 MiB per file at the LEDERG layer. Cloudflare plan limits may be lower than GitHub Release asset limits.
- Metadata and shard credentials are stored in the Factory Durable Object; PATs are AES-GCM encrypted with `FACTORY_VAULT_KEY`.

## Connecting GitHub

In LEDERG NET → Admin → API and tokens → GitHub media storage, add a fine-grained PAT with:
- Repository creation: Read and write (or Administration: Read and write)
- Contents: Read and write
- Repository access: All repositories, so the token can operate on the repo it creates

The system validates the GitHub identity, creates a new public repository, encrypts the PAT, and adds the repository to the media pool. The owner can pause or resume a shard at any time.

## API

- `GET /api/ledergtube/list?kind=video|audio` — public catalogue.
- `POST /api/ledergtube/upload?filename=...&title=...&description=...&kind=video|audio` — authenticated upload; raw file body, Content-Type and X-Media-Size headers.
- `DELETE /api/ledergtube/media/<uuid>` — admin-only removal.

LEDERG MUSIC shares this pool for new audio uploads after an active media shard is configured. Existing legacy music files remain available.

## Privacy and usage

This is a public media platform. GitHub repositories and Release assets are public; do not upload private, confidential, personal, or unauthorized copyrighted files. GitHub is not unlimited storage and may impose service, bandwidth, and rate limits.
