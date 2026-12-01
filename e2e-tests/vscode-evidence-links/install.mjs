/**
 * Packages this folder as a .vsix and installs it into VS Code.
 *
 *   node vscode-evidence-links/install.mjs [--package-only]
 *
 * Builds the .vsix directly with fflate (already an e2e-tests dependency) rather than
 * pulling in @vscode/vsce. Installs with the VS Code server's `code-server` CLI when
 * running in a dev container, otherwise with `code` on the PATH.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';

const dir = import.meta.dirname;
const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const files = ['package.json', 'extension.js', 'evidence.js'];

const escapeXml = (s) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);

const vsixManifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${manifest.name}" Version="${manifest.version}" Publisher="${manifest.publisher}" />
    <DisplayName>${escapeXml(manifest.displayName)}</DisplayName>
    <Description xml:space="preserve">${escapeXml(manifest.description)}</Description>
    <Categories>${manifest.categories.join(',')}</Categories>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${manifest.engines.vscode}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="${manifest.extensionKind.join(',')}" />
    </Properties>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
  </Assets>
</PackageManifest>
`;

const contentTypes = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json" />
  <Default Extension=".js" ContentType="application/javascript" />
  <Default Extension=".vsixmanifest" ContentType="text/xml" />
</Types>
`;

const vsix = join(tmpdir(), `${manifest.publisher}.${manifest.name}-${manifest.version}.vsix`);
writeFileSync(vsix, zipSync({
  '[Content_Types].xml': strToU8(contentTypes),
  'extension.vsixmanifest': strToU8(vsixManifest),
  ...Object.fromEntries(files.map((f) => [`extension/${f}`, readFileSync(join(dir, f))])),
}));
console.log(`Packaged ${vsix}`);

if (process.argv.includes('--package-only')) process.exit(0);

function findCli() {
  const serverBin = join(homedir(), '.vscode-server', 'bin');
  if (existsSync(serverBin)) {
    // Several server versions can be installed side by side; prefer the newest.
    const newest = readdirSync(serverBin)
      .map((commit) => join(serverBin, commit, 'bin', 'code-server'))
      .filter((cli) => existsSync(cli))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
    if (newest) return newest;
  }
  return 'code';
}

execFileSync(findCli(), ['--install-extension', vsix, '--force'], { stdio: 'inherit' });
console.log('Installed. Run "Developer: Reload Window" in VS Code to pick it up.');
