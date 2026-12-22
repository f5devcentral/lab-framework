import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

const devcontainerDir = resolve(process.cwd(), '.devcontainer');
const compose = readFileSync(resolve(devcontainerDir, 'docker-compose.yml'), 'utf8');
const dockerfile = readFileSync(resolve(devcontainerDir, 'Dockerfile'), 'utf8');

test('the certificate COPY source exists relative to the Compose build context', () => {
  const context = compose.match(/^\s+context:\s*(\S+)/m)?.[1];
  const source = dockerfile.match(/^COPY\s+(\S+)\s+\/usr\/local\/share\/ca-certificates\/extra\/\s*$/m)?.[1];

  expect(context).toBeDefined();
  expect(source).toBeDefined();
  expect(existsSync(resolve(devcontainerDir, context!, source!, '.gitkeep'))).toBe(true);
});

test('local certificates are ignored while the directory and ignore rules can be tracked', () => {
  const checkIgnore = (file: string) =>
    execFileSync('git', ['check-ignore', '--no-index', '-q', file], {
      cwd: devcontainerDir,
      stdio: 'ignore',
    });

  expect(() => checkIgnore('certs/example.crt')).not.toThrow();
  expect(() => checkIgnore('certs/.gitkeep')).toThrow();
  expect(() => checkIgnore('certs/.gitignore')).toThrow();
});
