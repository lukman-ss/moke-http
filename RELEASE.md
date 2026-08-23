# Release Process

This package uses GitHub Actions and `npm publish --provenance` to release to the npm registry.

## How to Release

1. Make your changes and commit them to `main`.
2. Update the version number using standard npm commands:
   ```sh
   npm version patch -m "chore: release %s"
   # Or 'minor', 'major'
   ```
3. Push to GitHub with tags:
   ```sh
   git push origin main --follow-tags
   ```
4. Create a GitHub Release for the tag. You can do this via the UI or CLI:
   ```sh
   gh release create v0.1.x --generate-notes
   ```
5. The GitHub Actions workflow `.github/workflows/publish.yml` will automatically:
   - Check out code
   - Run `npm ci`
   - Run `npm run typecheck`
   - Run `npm test`
   - Run `npm run build`
   - Run `npm pack --dry-run`
   - Publish to npm with provenance using Node 24

Note: We use OIDC provenance (`--provenance`) and Node 24 to publish the package securely and without warnings.
