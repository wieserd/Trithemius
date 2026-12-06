import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api';
import { AppSettings, UiLanguage } from '../types';

export const UI_LANGUAGES: Array<{
  code: UiLanguage;
  button: string;
  nativeName: string;
}> = [
  { code: 'en', button: 'EN', nativeName: 'English' },
  { code: 'de', button: 'GER', nativeName: 'Deutsch' },
  { code: 'es', button: 'ESP', nativeName: 'Español' },
  { code: 'it', button: 'IT', nativeName: 'Italiano' },
  { code: 'ru', button: 'RUS', nativeName: 'Русский' },
];

const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  uiDensity: 'comfortable',
  editorFontSize: 'normal',
  defaultEditorFont: 'serif',
  defaultWriteView: 'continuous',
};

const STORAGE_KEY = 'trithemius-app-settings';

const TRANSLATIONS: Record<UiLanguage, Record<string, string>> = {
  en: {
    // Topbar & Navigation
    'nav.projects': 'Projects',
    'nav.write': 'Write',
    'nav.studio': 'Studio',
    'nav.publish': 'Publish',
    'nav.compile': 'Compile',
    'nav.designStudio': 'Design Studio',
    'nav.designStudioDesc': 'Typography, headings, quotes, colors & themes',
    'nav.exportSetup': 'Export & Page Setup',
    'nav.exportSetupDesc': 'Format, trim size, margins, metadata & files',
    'nav.addons': 'Addons & Extensions',
    'nav.addonsDesc': 'Run & reload drop-in plugins',
    'nav.structure': 'Structure & Organizer',
    'nav.structureDesc': 'Miller columns, outline & trash',
    'nav.entities': 'Entities & Variables',
    'nav.entitiesDesc': 'Live characters, places & terms',
    'nav.blocks': 'Reusable Blocks',
    'nav.blocksDesc': 'Define once, reference anywhere',

    // Projects Dashboard
    'projects.subtitle': 'Local-first multi-window manuscript studio',
    'projects.appSettings': 'App Settings',
    'projects.importFiles': 'Import Files',
    'projects.newProject': 'New Project',
    'projects.yourProjects': 'Your Projects',
    'projects.open': 'Open',
    'projects.delete': 'Delete',
    'projects.empty': 'No projects yet. Create one or import your .scriv / Word / LaTeX / Markdown files.',

    // Write Page
    'write.structurePanel': 'Structure',
    'write.blocksPanel': 'Blocks',
    'write.entitiesPanel': 'Entities',
    'write.all': 'All',
    'write.focus': 'Focus',
    'write.print': 'Print',
    'write.pdfPreview': 'PDF Preview',
    'write.jump': 'Jump (⌘K)',
    'write.saved': 'Saved',
    'write.saving': 'Saving…',
    'write.editing': 'Editing',
    'write.words': 'words',
    'write.pageStart': 'Page Start',

    // Book Structure & Zones
    'book.structureTitle': 'Book Structure',
    'book.wordsTotal': 'words total',
    'book.frontMatter': 'Front Matter',
    'book.manuscript': 'Manuscript (Body)',
    'book.backMatter': 'Back Matter',
    'book.frontEmpty': 'Standard automatic title page is active.',
    'book.bodyEmpty': 'No chapters yet. Click + or drag files from Finder here.',
    'book.backEmpty': 'Optional: Afterword, Cast List, Glossary, Index.',
    'book.addClassicFront': 'Apply Classic Literary Front Matter',
    'book.bookOverview': 'Book Overview (3 Zones)',
    'book.millerColumns': 'Miller Columns',
    'book.trash': 'Trash',
    'book.targetZone': 'Target Zone',
    'book.addSection': 'Add Section',
    'book.addPage': 'Add Page',
    'book.pageType': 'Page Type',
    'book.moveTo': 'Move to:',
    'book.openInWriter': 'Open in Writer',
    'book.dropFilesBody': 'Drop files or drag items to Manuscript',

    // Page Starts & Zone Summaries
    'pageStart.auto': 'Auto (Default)',
    'pageStart.next': 'Next Page',
    'pageStart.odd': 'Odd (Right / Recto)',
    'pageStart.even': 'Even (Left / Verso)',
    'zone.front.roman': 'roman (i, ii)',
    'zone.front.restart': 'no page numbers',
    'zone.front.continuous': 'no printed numbers · counts silently',
    'zone.body.odd': 'Odd (Right)',
    'zone.body.next': 'Next Page',
    'zone.body.continuous': 'continuous numbering',
    'zone.body.restart': 'starts at page 1',

    // Pagination Modes
    'pag.continuousHidden': 'Continuous numbering, hidden in Front Matter (e.g. body starts on p. 9)',
    'pag.restartHidden': 'Manuscript restarts at page 1 (Front Matter unnumbered)',
    'pag.romanFront': 'Front Matter roman (i, ii, iii) + Manuscript starts at page 1',
    'pag.sectionTitle': 'Book Pagination, Front Matter & Odd/Even Starts',
    'pag.saveRules': 'Save Pagination Rules',
    'pag.numberingMode': 'Page Numbering (Front Matter → Manuscript)',
    'pag.bodyStartsOn': 'Manuscript (Body) Starts On',
    'pag.partsStartOn': 'Parts Start On',
    'pag.chaptersStartOn': 'Chapters Start On',
    'pag.oddOpt': 'Odd Page (Right / Recto)',
    'pag.nextOpt': 'Next Page (Odd or Even)',

    // Front / Back Special Pages & Cards
    'card.titlePageBadge': 'Title Page',
    'card.titlePageSyncNote': 'Synced with Book Title & Design Studio · Internal Workspace:',
    'card.printedTitle': 'Printed Book Title (Title Page & Running Headers)',
    'card.internalTitle': 'Internal Project Name (Workspace)',
    'card.subtitle': 'Subtitle',
    'card.author': 'Author',
    'card.publisher': 'Publisher / Imprint',
    'card.edition': 'Edition / Printing',
    'card.pubDate': 'Publication Date / Year',
    'card.saveTitleBtn': 'Save Title & Book Metadata',
    'card.savedCheck': 'Saved ✓',
    'card.tocTitle': 'Table of Contents (Auto-generated)',
    'card.tocNote': 'Generated automatically at this exact position in your PDF & EPUB with real printed page numbers.',
    'card.tocEmpty': 'No chapters or sections in the Manuscript yet.',
    'card.blankTitle': 'Blank Page',
    'card.blankNote': 'Remains completely blank in print (no running header or page number) — e.g. to prepare an odd-page start. Automatically skipped in reflowable EPUB.',
    'export.frontMatterNotice': 'Active Front Matter:',
    'export.frontMatterNoticeDesc': 'Order of Half-Title, Synopsis, Title Page, Copyright & Table of Contents is controlled directly by the Front Matter zone in Structure/Writer (no duplicate title page or TOC).',

    // App Settings Page
    'settings.title': 'Trithemius Settings',
    'settings.subtitle': 'Application & User Interface Preferences (applies across all projects)',
    'settings.languageTitle': 'Interface Language',
    'settings.languageDesc': 'Choose the display language for menus, toolbars, and studio panels. Default is English.',
    'settings.uiPrefsTitle': 'Editor & Interface Preferences',
    'settings.defaultFont': 'Default Editor Font',
    'settings.editorTextSize': 'Editor Text Size',
    'settings.uiDensity': 'Interface Density',
    'settings.defaultWriteMode': 'Default Writing View',
    'settings.densityComfortable': 'Comfortable',
    'settings.densityCompact': 'Compact',
    'settings.sizeSmall': 'Compact (15 px)',
    'settings.sizeNormal': 'Normal (16.5 px)',
    'settings.sizeLarge': 'Large (18.5 px)',
    'settings.foldersTitle': 'Studio Storage Folders',
    'settings.reveal': 'Reveal in Finder',
    'settings.aboutCredit': '2027 Created by Daniel Wieser',

    // Reusable Blocks JSON Export & Import
    'blocks.exportJson': 'Export JSON',
    'blocks.exportSingleJson': 'Export block as JSON',
    'blocks.importJson': 'Import JSON',
    'blocks.importAppend': 'Append',
    'blocks.importAppendDesc': 'Keep existing blocks and add imported ones',
    'blocks.importReplace': 'Replace',
    'blocks.importReplaceDesc': 'Remove current blocks and replace with imported file',
  },

  de: {
    'nav.projects': 'Projekte',
    'nav.write': 'Schreiben',
    'nav.studio': 'Studio',
    'nav.publish': 'Veröffentlichen',
    'nav.compile': 'Kompilieren',
    'nav.designStudio': 'Design Studio',
    'nav.designStudioDesc': 'Typografie, Überschriften, Zitate, Farben & Themes',
    'nav.exportSetup': 'Export & Seitenlayout',
    'nav.exportSetupDesc': 'Format, Buchmaße, Ränder, Metadaten & Dateien',
    'nav.addons': 'Addons & Erweiterungen',
    'nav.addonsDesc': 'Plugins ausführen & neu laden',
    'nav.structure': 'Struktur & Gliederung',
    'nav.structureDesc': 'Spalten, 3-Zonen-Übersicht & Papierkorb',
    'nav.entities': 'Entitäten & Figuren',
    'nav.entitiesDesc': 'Figuren, Orte & Begriffe',
    'nav.blocks': 'Wiederverwendbare Blöcke',
    'nav.blocksDesc': 'Einmal definieren, überall einfügen',

    'projects.subtitle': 'Lokales Multi-Window-Schreibstudio',
    'projects.appSettings': 'App-Einstellungen',
    'projects.importFiles': 'Dateien importieren',
    'projects.newProject': 'Neues Projekt',
    'projects.yourProjects': 'Deine Projekte',
    'projects.open': 'Öffnen',
    'projects.delete': 'Löschen',
    'projects.empty': 'Noch keine Projekte. Lege ein Projekt an oder importiere .scriv-, Word-, LaTeX- oder Markdown-Dateien.',

    'write.structurePanel': 'Struktur',
    'write.blocksPanel': 'Blöcke',
    'write.entitiesPanel': 'Entitäten',
    'write.all': 'Alle',
    'write.focus': 'Fokus',
    'write.print': 'Druckbild',
    'write.pdfPreview': 'PDF-Vorschau',
    'write.jump': 'Springen (⌘K)',
    'write.saved': 'Gespeichert',
    'write.saving': 'Speichert…',
    'write.editing': 'Bearbeitet',
    'write.words': 'Wörter',
    'write.pageStart': 'Seitenanfang',

    'book.structureTitle': 'Buchstruktur',
    'book.wordsTotal': 'Wörter gesamt',
    'book.frontMatter': 'Front Matter (Titelei)',
    'book.manuscript': 'Manuscript (Hauptteil)',
    'book.backMatter': 'Back Matter (Anhang)',
    'book.frontEmpty': 'Automatische Standard-Titelseite aktiv.',
    'book.bodyEmpty': 'Noch keine Kapitel. Klicke + oder ziehe Dateien hierher.',
    'book.backEmpty': 'Optional: Nachwort, Personenregister, Glossar, Index.',
    'book.addClassicFront': 'Klassische Titelei anlegen',
    'book.bookOverview': 'Buch-Übersicht (3 Zonen)',
    'book.millerColumns': 'Spaltenansicht',
    'book.trash': 'Papierkorb',
    'book.targetZone': 'Ziel-Zone',
    'book.addSection': 'Abschnitt anlegen',
    'book.addPage': 'Seite anlegen',
    'book.pageType': 'Seitentyp',
    'book.moveTo': 'Verschieben nach:',
    'book.openInWriter': 'Im Editor öffnen',
    'book.dropFilesBody': 'Dateien oder Elemente ins Manuskript ziehen',

    'pageStart.auto': 'Auto (Standard)',
    'pageStart.next': 'Nächste Seite',
    'pageStart.odd': 'Ungerade (Rechts)',
    'pageStart.even': 'Gerade (Links)',
    'zone.front.roman': 'römisch (i, ii)',
    'zone.front.restart': 'ohne Seitenzahlen',
    'zone.front.continuous': 'keine Seitenzahlen · zählt still mit',
    'zone.body.odd': 'Ungerade (Rechts)',
    'zone.body.next': 'Nächste Seite',
    'zone.body.continuous': 'Zählung fortlaufend',
    'zone.body.restart': 'ab Seite 1',

    'pag.continuousHidden': 'Durchgehend zählen, im Front Matter ausblenden (z. B. Start auf Seite 9)',
    'pag.restartHidden': 'Hauptteil neu ab Seite 1 (Front Matter ohne Zahlen)',
    'pag.romanFront': 'Front Matter römisch (i, ii, iii) + Hauptteil ab Seite 1',
    'pag.sectionTitle': 'Buch-Pagination, Titelei & Ungerade/Gerade Seitenanfänge',
    'pag.saveRules': 'Paginierung speichern',
    'pag.numberingMode': 'Seitenzählung (Front Matter → Hauptteil)',
    'pag.bodyStartsOn': 'Hauptteil beginnt auf',
    'pag.partsStartOn': 'Teile beginnen auf',
    'pag.chaptersStartOn': 'Kapitel beginnen auf',
    'pag.oddOpt': 'Ungerade Seite (Rechts / Recto)',
    'pag.nextOpt': 'Nächste Seite (Ungerade oder Gerade)',

    'card.titlePageBadge': 'Titelseite',
    'card.titlePageSyncNote': 'Synchron mit Buchtitel & Design Studio · Interner Projektname:',
    'card.printedTitle': 'Buchtitel (Titelseite & Kolumnentitel)',
    'card.internalTitle': 'Interner Projektname (Workspace)',
    'card.subtitle': 'Untertitel',
    'card.author': 'Autor',
    'card.publisher': 'Verlag / Imprint',
    'card.edition': 'Auflage / Ausgabe',
    'card.pubDate': 'Erscheinungsdatum',
    'card.saveTitleBtn': 'Buchtitel & Daten speichern',
    'card.savedCheck': 'Gespeichert ✓',
    'card.tocTitle': 'Inhaltsverzeichnis (Automatisch erzeugt)',
    'card.tocNote': 'Wird bei PDF- & EPUB-Export exakt an dieser Position mit echten Seitenzahlen generiert.',
    'card.tocEmpty': 'Noch keine Kapitel im Hauptteil vorhanden.',
    'card.blankTitle': 'Leerseite (Vakat)',
    'card.blankNote': 'Bleibt im Druck komplett leer (ohne Kopfzeile/Seitenzahl). Im EPUB automatisch übersprungen.',
    'export.frontMatterNotice': 'Aktive Titelei (Front Matter):',
    'export.frontMatterNoticeDesc': 'Reihenfolge von Schmutzseite, Synopsis, Titelseite, Copyright & Inhaltsverzeichnis wird direkt über Front Matter gesteuert (keine Duplikate).',

    'settings.title': 'Trithemius Einstellungen',
    'settings.subtitle': 'Programm- & UI-Einstellungen (gelten für alle Projekte)',
    'settings.languageTitle': 'Sprache der Benutzeroberfläche',
    'settings.languageDesc': 'Wähle die Anzeigesprache für Menüs, Leisten und Panels. Standard ist Englisch.',
    'settings.uiPrefsTitle': 'Editor- & Darstellungseinstellungen',
    'settings.defaultFont': 'Standard-Editorschrift',
    'settings.editorTextSize': 'Textgröße im Editor',
    'settings.uiDensity': 'Oberflächen-Dichte',
    'settings.defaultWriteMode': 'Standard-Ansicht beim Schreiben',
    'settings.densityComfortable': 'Komfortabel',
    'settings.densityCompact': 'Kompakt',
    'settings.sizeSmall': 'Kompakt (15 px)',
    'settings.sizeNormal': 'Normal (16,5 px)',
    'settings.sizeLarge': 'Groß (18,5 px)',
    'settings.foldersTitle': 'Programmordner',
    'settings.reveal': 'Im Finder zeigen',
    'settings.aboutCredit': '2027 Created by Daniel Wieser',

    'blocks.exportJson': 'JSON exportieren',
    'blocks.exportSingleJson': 'Block als JSON exportieren',
    'blocks.importJson': 'JSON importieren',
    'blocks.importAppend': 'Anhängen (Append)',
    'blocks.importAppendDesc': 'Vorhandene Blöcke behalten und importierte hinzufügen',
    'blocks.importReplace': 'Ersetzen (Replace)',
    'blocks.importReplaceDesc': 'Aktuelle Blöcke entfernen und durch Datei ersetzen',
  },

  es: {
    'nav.projects': 'Proyectos',
    'nav.write': 'Escribir',
    'nav.studio': 'Estudio',
    'nav.publish': 'Publicar',
    'nav.compile': 'Compilar',
    'nav.designStudio': 'Estudio de Diseño',
    'nav.designStudioDesc': 'Tipografía, títulos, citas, colores y temas',
    'nav.exportSetup': 'Exportar y Página',
    'nav.exportSetupDesc': 'Formato, tamaño de corte, márgenes y metadatos',
    'nav.addons': 'Complementos',
    'nav.addonsDesc': 'Ejecutar y recargar extensiones',
    'nav.structure': 'Estructura y Organización',
    'nav.structureDesc': 'Columnas, esquema de 3 zonas y papelera',
    'nav.entities': 'Entidades y Personajes',
    'nav.entitiesDesc': 'Personajes, lugares y términos',
    'nav.blocks': 'Bloques Reutilizables',
    'nav.blocksDesc': 'Define una vez, inserta en cualquier parte',

    'projects.subtitle': 'Estudio de escritura local multiventana',
    'projects.appSettings': 'Ajustes de la App',
    'projects.importFiles': 'Importar archivos',
    'projects.newProject': 'Nuevo proyecto',
    'projects.yourProjects': 'Tus proyectos',
    'projects.open': 'Abrir',
    'projects.delete': 'Eliminar',
    'projects.empty': 'Aún no hay proyectos. Crea uno o importa archivos .scriv / Word / LaTeX / Markdown.',

    'write.structurePanel': 'Estructura',
    'write.blocksPanel': 'Bloques',
    'write.entitiesPanel': 'Entidades',
    'write.all': 'Todo',
    'write.focus': 'Enfoque',
    'write.print': 'Impresión',
    'write.pdfPreview': 'Vista PDF',
    'write.jump': 'Ir a (⌘K)',
    'write.saved': 'Guardado',
    'write.saving': 'Guardando…',
    'write.editing': 'Editando',
    'write.words': 'palabras',
    'write.pageStart': 'Inicio de página',

    'book.structureTitle': 'Estructura del Libro',
    'book.wordsTotal': 'palabras en total',
    'book.frontMatter': 'Preliminares (Front Matter)',
    'book.manuscript': 'Manuscrito (Cuerpo)',
    'book.backMatter': 'Finales (Back Matter)',
    'book.frontEmpty': 'Portada automática estándar activa.',
    'book.bodyEmpty': 'Sin capítulos aún. Pulsa + o arrastra archivos aquí.',
    'book.backEmpty': 'Opcional: Epílogo, Reparto, Glosario, Índice.',
    'book.addClassicFront': 'Crear preliminares literarios clásicos',
    'book.bookOverview': 'Vista del Libro (3 Zonas)',
    'book.millerColumns': 'Columnas Miller',
    'book.trash': 'Papelera',
    'book.targetZone': 'Zona destino',
    'book.addSection': 'Añadir sección',
    'book.addPage': 'Añadir página',
    'book.pageType': 'Tipo de página',
    'book.moveTo': 'Mover a:',
    'book.openInWriter': 'Abrir en Editor',
    'book.dropFilesBody': 'Suelta archivos o elementos en el Manuscrito',

    'pageStart.auto': 'Auto (Predeterminado)',
    'pageStart.next': 'Página siguiente',
    'pageStart.odd': 'Impar (Derecha / Recto)',
    'pageStart.even': 'Par (Izquierda / Verso)',
    'zone.front.roman': 'romanos (i, ii)',
    'zone.front.restart': 'sin números de página',
    'zone.front.continuous': 'sin números visibles · cuenta en silencio',
    'zone.body.odd': 'Impar (Derecha)',
    'zone.body.next': 'Página siguiente',
    'zone.body.continuous': 'numeración continua',
    'zone.body.restart': 'empieza en pág. 1',

    'pag.continuousHidden': 'Numeración continua, oculta en preliminares (ej. empieza en pág. 9)',
    'pag.restartHidden': 'El cuerpo reinicia en página 1 (preliminares sin números)',
    'pag.romanFront': 'Preliminares en romanos (i, ii, iii) + cuerpo desde pág. 1',
    'pag.sectionTitle': 'Paginación del Libro, Preliminares e Inicio Impar/Par',
    'pag.saveRules': 'Guardar paginación',
    'pag.numberingMode': 'Numeración de páginas',
    'pag.bodyStartsOn': 'El manuscrito empieza en',
    'pag.partsStartOn': 'Las partes empiezan en',
    'pag.chaptersStartOn': 'Los capítulos empiezan en',
    'pag.oddOpt': 'Página impar (Derecha / Recto)',
    'pag.nextOpt': 'Página siguiente (Impar o Par)',

    'card.titlePageBadge': 'Portada',
    'card.titlePageSyncNote': 'Sincronizado con el Título del Libro · Proyecto interno:',
    'card.printedTitle': 'Título impreso del libro',
    'card.internalTitle': 'Nombre interno del proyecto',
    'card.subtitle': 'Subtítulo',
    'card.author': 'Autor',
    'card.publisher': 'Editorial / Sello',
    'card.edition': 'Edición',
    'card.pubDate': 'Fecha de publicación',
    'card.saveTitleBtn': 'Guardar título y metadatos',
    'card.savedCheck': 'Guardado ✓',
    'card.tocTitle': 'Índice de contenidos (Automático)',
    'card.tocNote': 'Se genera automáticamente en esta posición exacta con los números de página reales.',
    'card.tocEmpty': 'Aún no hay capítulos en el Manuscrito.',
    'card.blankTitle': 'Página en blanco',
    'card.blankNote': 'Permanece completamente en blanco en impresión. Se omite en EPUB.',
    'export.frontMatterNotice': 'Preliminares activos:',
    'export.frontMatterNoticeDesc': 'El orden de portadilla, sinopsis, portada, copyright e índice se controla desde la zona Front Matter.',

    'settings.title': 'Ajustes de Trithemius',
    'settings.subtitle': 'Preferencias de aplicación e interfaz (para todos los proyectos)',
    'settings.languageTitle': 'Idioma de la interfaz',
    'settings.languageDesc': 'Elige el idioma de menús, barras y paneles. Inglés es el predeterminado.',
    'settings.uiPrefsTitle': 'Preferencias del editor e interfaz',
    'settings.defaultFont': 'Fuente predeterminada',
    'settings.editorTextSize': 'Tamaño de texto',
    'settings.uiDensity': 'Densidad de interfaz',
    'settings.defaultWriteMode': 'Vista de escritura predeterminada',
    'settings.densityComfortable': 'Cómoda',
    'settings.densityCompact': 'Compacta',
    'settings.sizeSmall': 'Pequeño (15 px)',
    'settings.sizeNormal': 'Normal (16.5 px)',
    'settings.sizeLarge': 'Grande (18.5 px)',
    'settings.foldersTitle': 'Carpetas del estudio',
    'settings.reveal': 'Mostrar en Finder',
    'settings.aboutCredit': '2027 Created by Daniel Wieser',

    'blocks.exportJson': 'Exportar JSON',
    'blocks.exportSingleJson': 'Exportar bloque como JSON',
    'blocks.importJson': 'Importar JSON',
    'blocks.importAppend': 'Añadir (Append)',
    'blocks.importAppendDesc': 'Mantener bloques actuales y añadir los importados',
    'blocks.importReplace': 'Reemplazar (Replace)',
    'blocks.importReplaceDesc': 'Eliminar bloques actuales y reemplazar con el archivo',
  },

  it: {
    'nav.projects': 'Progetti',
    'nav.write': 'Scrivi',
    'nav.studio': 'Studio',
    'nav.publish': 'Pubblica',
    'nav.compile': 'Compila',
    'nav.designStudio': 'Design Studio',
    'nav.designStudioDesc': 'Tipografia, titoli, citazioni, colori e temi',
    'nav.exportSetup': 'Esporta e Pagina',
    'nav.exportSetupDesc': 'Formato, dimensioni, margini e metadati',
    'nav.addons': 'Componenti aggiuntivi',
    'nav.addonsDesc': 'Esegui e ricarica estensioni',
    'nav.structure': 'Struttura e Organizzazione',
    'nav.structureDesc': 'Colonne, schema a 3 zone e cestino',
    'nav.entities': 'Entità e Personaggi',
    'nav.entitiesDesc': 'Personaggi, luoghi e concetti',
    'nav.blocks': 'Blocchi Riutilizzabili',
    'nav.blocksDesc': 'Definisci una volta, inserisci ovunque',

    'projects.subtitle': 'Studio di scrittura locale multi-finestra',
    'projects.appSettings': 'Impostazioni App',
    'projects.importFiles': 'Importa file',
    'projects.newProject': 'Nuovo progetto',
    'projects.yourProjects': 'I tuoi progetti',
    'projects.open': 'Apri',
    'projects.delete': 'Elimina',
    'projects.empty': 'Nessun progetto. Creane uno o importa file .scriv / Word / LaTeX / Markdown.',

    'write.structurePanel': 'Struttura',
    'write.blocksPanel': 'Blocchi',
    'write.entitiesPanel': 'Entità',
    'write.all': 'Tutto',
    'write.focus': 'Focus',
    'write.print': 'Stampa',
    'write.pdfPreview': 'Anteprima PDF',
    'write.jump': 'Vai a (⌘K)',
    'write.saved': 'Salvato',
    'write.saving': 'Salvataggio…',
    'write.editing': 'Modifica',
    'write.words': 'parole',
    'write.pageStart': 'Inizio pagina',

    'book.structureTitle': 'Struttura del Libro',
    'book.wordsTotal': 'parole totali',
    'book.frontMatter': 'Pagine preliminari (Front Matter)',
    'book.manuscript': 'Manoscritto (Corpo)',
    'book.backMatter': 'Appendici (Back Matter)',
    'book.frontEmpty': 'Frontespizio automatico predefinito attivo.',
    'book.bodyEmpty': 'Nessun capitolo. Clicca + o trascina file qui.',
    'book.backEmpty': 'Opzionale: Postfazione, Personaggi, Glossario, Indice.',
    'book.addClassicFront': 'Crea pagine preliminari classiche',
    'book.bookOverview': 'Panoramica Libro (3 Zone)',
    'book.millerColumns': 'Colonne Miller',
    'book.trash': 'Cestino',
    'book.targetZone': 'Zona di destinazione',
    'book.addSection': 'Aggiungi sezione',
    'book.addPage': 'Aggiungi pagina',
    'book.pageType': 'Tipo di pagina',
    'book.moveTo': 'Sposta in:',
    'book.openInWriter': 'Apri nell’Editor',
    'book.dropFilesBody': 'Rilascia file o elementi nel Manoscritto',

    'pageStart.auto': 'Auto (Predefinito)',
    'pageStart.next': 'Pagina successiva',
    'pageStart.odd': 'Dispari (Destra / Recto)',
    'pageStart.even': 'Pari (Sinistra / Verso)',
    'zone.front.roman': 'romani (i, ii)',
    'zone.front.restart': 'senza numeri di pagina',
    'zone.front.continuous': 'numeri nascosti · conteggio continuo',
    'zone.body.odd': 'Dispari (Destra)',
    'zone.body.next': 'Pagina successiva',
    'zone.body.continuous': 'numerazione continua',
    'zone.body.restart': 'inizia da p. 1',

    'pag.continuousHidden': 'Numerazione continua, nascosta nei preliminari (es. corpo a p. 9)',
    'pag.restartHidden': 'Il corpo riparte da pagina 1 (preliminari non numerati)',
    'pag.romanFront': 'Preliminari in numeri romani (i, ii, iii) + corpo da p. 1',
    'pag.sectionTitle': 'Impaginazione, Preliminari e Inizio Pari/Dispari',
    'pag.saveRules': 'Salva paginazione',
    'pag.numberingMode': 'Numerazione pagine',
    'pag.bodyStartsOn': 'Il manoscritto inizia su',
    'pag.partsStartOn': 'Le parti iniziano su',
    'pag.chaptersStartOn': 'I capitoli iniziano su',
    'pag.oddOpt': 'Pagina dispari (Destra / Recto)',
    'pag.nextOpt': 'Pagina successiva (Pari o Dispari)',

    'card.titlePageBadge': 'Frontespizio',
    'card.titlePageSyncNote': 'Sincronizzato con il Titolo del Libro · Progetto interno:',
    'card.printedTitle': 'Titolo stampato del libro',
    'card.internalTitle': 'Nome interno del progetto',
    'card.subtitle': 'Sottotitolo',
    'card.author': 'Autore',
    'card.publisher': 'Editore',
    'card.edition': 'Edizione',
    'card.pubDate': 'Data di pubblicazione',
    'card.saveTitleBtn': 'Salva titolo e metadati',
    'card.savedCheck': 'Salvato ✓',
    'card.tocTitle': 'Sommario (Generato automaticamente)',
    'card.tocNote': 'Generato automaticamente in questa posizione esatta con i numeri di pagina reali.',
    'card.tocEmpty': 'Nessun capitolo presente nel Manoscritto.',
    'card.blankTitle': 'Pagina bianca',
    'card.blankNote': 'Rimane completamente vuota in stampa. Saltata automaticamente in EPUB.',
    'export.frontMatterNotice': 'Pagine preliminari attive:',
    'export.frontMatterNoticeDesc': 'L’ordine di occhietto, sinossi, frontespizio, copyright e sommario è controllato dalla zona Front Matter.',

    'settings.title': 'Impostazioni Trithemius',
    'settings.subtitle': 'Preferenze dell’applicazione e dell’interfaccia (valide per tutti i progetti)',
    'settings.languageTitle': 'Lingua dell’interfaccia',
    'settings.languageDesc': 'Scegli la lingua per menu, barre e pannelli. Predefinito: inglese.',
    'settings.uiPrefsTitle': 'Preferenze editor e interfaccia',
    'settings.defaultFont': 'Carattere predefinito',
    'settings.editorTextSize': 'Dimensione testo editor',
    'settings.uiDensity': 'Densità interfaccia',
    'settings.defaultWriteMode': 'Modalità di scrittura predefinita',
    'settings.densityComfortable': 'Comoda',
    'settings.densityCompact': 'Compatta',
    'settings.sizeSmall': 'Piccolo (15 px)',
    'settings.sizeNormal': 'Normale (16.5 px)',
    'settings.sizeLarge': 'Grande (18.5 px)',
    'settings.foldersTitle': 'Cartelle dello studio',
    'settings.reveal': 'Mostra nel Finder',
    'settings.aboutCredit': '2027 Created by Daniel Wieser',

    'blocks.exportJson': 'Esporta JSON',
    'blocks.exportSingleJson': 'Esporta blocco come JSON',
    'blocks.importJson': 'Importa JSON',
    'blocks.importAppend': 'Aggiungi (Append)',
    'blocks.importAppendDesc': 'Mantieni i blocchi esistenti e aggiungi quelli importati',
    'blocks.importReplace': 'Sostituisci (Replace)',
    'blocks.importReplaceDesc': 'Rimuovi i blocchi attuali e sostituisci con il file',
  },

  ru: {
    'nav.projects': 'Проекты',
    'nav.write': 'Редактор',
    'nav.studio': 'Студия',
    'nav.publish': 'Публикация',
    'nav.compile': 'Собрать книгу',
    'nav.designStudio': 'Студия дизайна',
    'nav.designStudioDesc': 'Типографика, заголовки, цитаты, цвета и темы',
    'nav.exportSetup': 'Экспорт и макет',
    'nav.exportSetupDesc': 'Формат, обрезной формат, поля, метаданные и файлы',
    'nav.addons': 'Расширения',
    'nav.addonsDesc': 'Запуск и обновление плагинов',
    'nav.structure': 'Структура книги',
    'nav.structureDesc': 'Колонки, 3 зоны книги и корзина',
    'nav.entities': 'Персонажи и понятия',
    'nav.entitiesDesc': 'Персонажи, места и термины',
    'nav.blocks': 'Текстовые блоки',
    'nav.blocksDesc': 'Создайте один раз, вставляйте везде',

    'projects.subtitle': 'Локальная многооконная студия для создания книг',
    'projects.appSettings': 'Настройки приложения',
    'projects.importFiles': 'Импорт файлов',
    'projects.newProject': 'Новый проект',
    'projects.yourProjects': 'Ваши проекты',
    'projects.open': 'Открыть',
    'projects.delete': 'Удалить',
    'projects.empty': 'Проектов пока нет. Создайте новый или импортируйте .scriv / Word / LaTeX / Markdown.',

    'write.structurePanel': 'Структура',
    'write.blocksPanel': 'Блоки',
    'write.entitiesPanel': 'Персонажи',
    'write.all': 'Все',
    'write.focus': 'Фокус',
    'write.print': 'Печать',
    'write.pdfPreview': 'Предпросмотр PDF',
    'write.jump': 'Переход (⌘K)',
    'write.saved': 'Сохранено',
    'write.saving': 'Сохранение…',
    'write.editing': 'Правка',
    'write.words': 'слов',
    'write.pageStart': 'Начало страницы',

    'book.structureTitle': 'Структура книги',
    'book.wordsTotal': 'слов всего',
    'book.frontMatter': 'Вводные страницы (Front Matter)',
    'book.manuscript': 'Основной текст (Рукопись)',
    'book.backMatter': 'Приложения (Back Matter)',
    'book.frontEmpty': 'Используется автоматический титульный лист.',
    'book.bodyEmpty': 'Глав пока нет. Нажмите + или перетащите файлы.',
    'book.backEmpty': 'Дополнительно: Послесловие, Список персонажей, Глоссарий, Указатель.',
    'book.addClassicFront': 'Создать классический вводный блок',
    'book.bookOverview': 'Обзор книги (3 зоны)',
    'book.millerColumns': 'Колонки',
    'book.trash': 'Корзина',
    'book.targetZone': 'Целевая зона',
    'book.addSection': 'Добавить раздел',
    'book.addPage': 'Добавить страницу',
    'book.pageType': 'Тип страницы',
    'book.moveTo': 'Переместить в:',
    'book.openInWriter': 'Открыть в редакторе',
    'book.dropFilesBody': 'Перетащите файлы или элементы в Основной текст',

    'pageStart.auto': 'Авто (по умолчанию)',
    'pageStart.next': 'Следующая страница',
    'pageStart.odd': 'Нечётная (Справа / Recto)',
    'pageStart.even': 'Чётная (Слева / Verso)',
    'zone.front.roman': 'римские (i, ii)',
    'zone.front.restart': 'без номеров страниц',
    'zone.front.continuous': 'номера скрыты · сквозной счёт',
    'zone.body.odd': 'Нечётная (Справа)',
    'zone.body.next': 'Следующая',
    'zone.body.continuous': 'сквозная нумерация',
    'zone.body.restart': 'с 1-й страницы',

    'pag.continuousHidden': 'Сквозная нумерация, скрыта во вводной части (напр. старт со стр. 9)',
    'pag.restartHidden': 'Основной текст начинается с 1-й страницы (вводные без номеров)',
    'pag.romanFront': 'Римские цифры во вводной части (i, ii, iii) + основной текст со стр. 1',
    'pag.sectionTitle': 'Нумерация страниц, вводная часть и чётность спусков',
    'pag.saveRules': 'Сохранить пагинацию',
    'pag.numberingMode': 'Нумерация страниц (Вводная часть → Основной текст)',
    'pag.bodyStartsOn': 'Основной текст начинается на',
    'pag.partsStartOn': 'Части книги начинаются на',
    'pag.chaptersStartOn': 'Главы начинаются на',
    'pag.oddOpt': 'Нечётная страница (Правая / Recto)',
    'pag.nextOpt': 'Следующая страница (любая)',

    'card.titlePageBadge': 'Титульный лист',
    'card.titlePageSyncNote': 'Синхронизировано с названием книги и Студией дизайна · Внутренний проект:',
    'card.printedTitle': 'Название книги (для печати и колонтитулов)',
    'card.internalTitle': 'Внутреннее имя проекта (рабочее)',
    'card.subtitle': 'Подзаголовок',
    'card.author': 'Автор',
    'card.publisher': 'Издательство',
    'card.edition': 'Издание / Тираж',
    'card.pubDate': 'Год / Дата выхода',
    'card.saveTitleBtn': 'Сохранить название и данные',
    'card.savedCheck': 'Сохранено ✓',
    'card.tocTitle': 'Оглавление (Автоматически)',
    'card.tocNote': 'Формируется автоматически ровно на этом месте с реальными номерами страниц в PDF и EPUB.',
    'card.tocEmpty': 'В основном тексте пока нет глав.',
    'card.blankTitle': 'Пустая страница (Оборот)',
    'card.blankNote': 'Остаётся полностью пустой при печати (без колонтитулов и номеров). В EPUB пропускается.',
    'export.frontMatterNotice': 'Активный блок вводных страниц:',
    'export.frontMatterNoticeDesc': 'Порядок авантитула, аннотации, титула, копирайта и оглавления задаётся в зоне Front Matter.',

    'settings.title': 'Настройки Trithemius',
    'settings.subtitle': 'Глобальные настройки программы и интерфейса (для всех проектов)',
    'settings.languageTitle': 'Язык интерфейса',
    'settings.languageDesc': 'Выберите язык меню, панелей и инструментов. По умолчанию — английский.',
    'settings.uiPrefsTitle': 'Настройки редактора и интерфейса',
    'settings.defaultFont': 'Шрифт редактора по умолчанию',
    'settings.editorTextSize': 'Размер текста в редакторе',
    'settings.uiDensity': 'Плотность интерфейса',
    'settings.defaultWriteMode': 'Режим письма по умолчанию',
    'settings.densityComfortable': 'Свободный',
    'settings.densityCompact': 'Компактный',
    'settings.sizeSmall': 'Мелкий (15 px)',
    'settings.sizeNormal': 'Обычный (16.5 px)',
    'settings.sizeLarge': 'Крупный (18.5 px)',
    'settings.foldersTitle': 'Папки студии',
    'settings.reveal': 'Показать в Finder',
    'settings.aboutCredit': '2027 Created by Daniel Wieser',

    'blocks.exportJson': 'Экспорт JSON',
    'blocks.exportSingleJson': 'Экспорт блока в JSON',
    'blocks.importJson': 'Импорт JSON',
    'blocks.importAppend': 'Добавить (Append)',
    'blocks.importAppendDesc': 'Сохранить текущие блоки и добавить импортированные',
    'blocks.importReplace': 'Заменить (Replace)',
    'blocks.importReplaceDesc': 'Удалить текущие блоки и заменить их из файла',
  },
};

function readLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<AppSettings>;
      return {
        language:
          p.language === 'de' || p.language === 'es' || p.language === 'it' || p.language === 'ru'
            ? p.language
            : 'en',
        uiDensity: p.uiDensity === 'compact' ? 'compact' : 'comfortable',
        editorFontSize:
          p.editorFontSize === 'small' || p.editorFontSize === 'large' ? p.editorFontSize : 'normal',
        defaultEditorFont:
          p.defaultEditorFont === 'sans' || p.defaultEditorFont === 'mono' ? p.defaultEditorFont : 'serif',
        defaultWriteView:
          p.defaultWriteView === 'single' || p.defaultWriteView === 'print' ? p.defaultWriteView : 'continuous',
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

function applyRootAttributes(settings: AppSettings) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = settings.language;
  document.documentElement.dataset.uiDensity = settings.uiDensity;
  document.documentElement.dataset.editorSize = settings.editorFontSize;
}

interface AppSettingsContextValue {
  settings: AppSettings;
  language: UiLanguage;
  setLanguage: (lang: UiLanguage) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  t: (key: string) => string;
}

const AppSettingsContext = createContext<AppSettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  language: 'en',
  setLanguage: async () => {},
  updateSettings: async () => {},
  t: (key) => TRANSLATIONS.en[key] ?? key,
});

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const init = readLocalSettings();
    applyRootAttributes(init);
    return init;
  });

  useEffect(() => {
    applyRootAttributes(settings);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    let active = true;
    api
      .getAppSettings()
      .then((res) => {
        if (active && res.settings) {
          setSettings(res.settings);
        }
      })
      .catch(() => {});

    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(STORAGE_KEY) : null;
    if (channel) {
      channel.onmessage = (ev) => {
        if (ev.data && typeof ev.data === 'object') {
          setSettings(ev.data as AppSettings);
        }
      };
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSettings(readLocalSettings());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const optimistic: AppSettings = { ...settings, ...patch };
    setSettings(optimistic);
    try {
      const res = await api.updateAppSettings(patch);
      setSettings(res.settings);
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(STORAGE_KEY);
        ch.postMessage(res.settings);
        ch.close();
      }
    } catch {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(STORAGE_KEY);
        ch.postMessage(optimistic);
        ch.close();
      }
    }
  }, [settings]);

  const setLanguage = useCallback(
    async (lang: UiLanguage) => {
      await updateSettings({ language: lang });
    },
    [updateSettings]
  );

  const t = useCallback(
    (key: string): string => TRANSLATIONS[settings.language]?.[key] ?? TRANSLATIONS.en[key] ?? key,
    [settings.language]
  );

  return (
    <AppSettingsContext.Provider
      value={{
        settings,
        language: settings.language,
        setLanguage,
        updateSettings,
        t,
      }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useI18n() {
  return useContext(AppSettingsContext);
}
