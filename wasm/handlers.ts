// What this realm's functions are reached by. dist/manifest.json lists every one with the description
// and the schemas a caller sees: change a function there and in its file together.
import { applyEdits, findInDocument, getOutline, proposeEdits, readSection } from "./docs-editor.ts";
import { indexFiles, indexFolder, probe, read, status, sync } from "./drive-index.ts";
import { FileAgreement } from "./file-agreement.ts";
import { GoogleDriveFile } from "./google-drive-file.ts";

// The host finds a function by its name alone, so no two may share one, whatever their namespaces.
export default {
  // docs_editor
  applyEdits: applyEdits,
  findInDocument: findInDocument,
  getOutline: getOutline,
  proposeEdits: proposeEdits,
  readSection: readSection,
  // drive_index
  indexFiles: indexFiles,
  indexFolder: indexFolder,
  probe: probe,
  read: read,
  status: status,
  sync: sync,
};

// The host finds a type's class by its methods' namespace, which is the class's name in lower case.
// The types are FileAgreement and GoogleDriveFile, so each is exported under its namespace's name.

/** The methods of FileAgreement, in the namespace `file_agreement`. */
export class File_Agreement extends FileAgreement {}

/** The methods of GoogleDriveFile, in the namespace `google_drive_file`. */
export class Google_Drive_File extends GoogleDriveFile {}
