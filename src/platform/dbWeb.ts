// Browser dev mode only: registers the jeep-sqlite element the SQLite plugin's web build uses.
// db.ts imports this lazily under import.meta.env.DEV, so it stays out of production builds.
import { defineCustomElements } from 'jeep-sqlite/loader';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

export async function defineJeepSqlite(): Promise<void> {
  defineCustomElements(window);
  const element = document.createElement('jeep-sqlite');
  element.setAttribute('wasmpath', sqlWasmUrl.slice(0, sqlWasmUrl.lastIndexOf('/')));
  document.body.appendChild(element);
  await customElements.whenDefined('jeep-sqlite');
}
