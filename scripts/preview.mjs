import { existsSync } from 'node:fs';
import {
  adminPreviewUrl,
  deployAdminPreview,
  deployPublicPreview,
  loadPreviewConfig,
  PREVIEW_CONFIG_PATH,
  PREVIEW_EXAMPLE_PATH,
  publicPreviewUrl,
} from './lib/preview.mjs';
import { syncPreviewResources } from './lib/preview-sync.mjs';

const command = process.argv[2] ?? 'help';

function printHelp() {
  console.log(`Uso: node scripts/preview.mjs <comando>

Comandos:
  deploy-admin   Construye y despliega el admin preview (workers.dev + Access)
  sync           Copia el D1/R2 local actual a los recursos preview (sin datos privados)
  deploy-public  Construye y despliega la web pública preview (noindex, sin formulario)
  url            Muestra las URLs de preview configuradas

Configuración local (no se versiona):
  1. Copia ${PREVIEW_EXAMPLE_PATH}
     a ${PREVIEW_CONFIG_PATH}
  2. Rellena el ID de la D1 preview, emails/Access y la URL r2.dev pública preview.`);
}

async function main() {
  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }
  if (command === 'url') {
    const config = loadPreviewConfig();
    console.log(`Admin:  ${adminPreviewUrl(config)}`);
    console.log(`Público: ${publicPreviewUrl(config)}`);
    return;
  }
  if (command === 'deploy-admin') {
    if (!existsSync(PREVIEW_CONFIG_PATH)) loadPreviewConfig();
    const config = loadPreviewConfig();
    deployAdminPreview(config);
    return;
  }
  if (command === 'sync') {
    const config = loadPreviewConfig();
    await syncPreviewResources(config);
    return;
  }
  if (command === 'deploy-public') {
    const config = loadPreviewConfig({ requireR2DevUrl: true });
    deployPublicPreview(config);
    return;
  }
  printHelp();
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
