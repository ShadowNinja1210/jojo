// Copies the hub web app into the Capacitor web dir so the APK and the hub serve the same code.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('www', { recursive: true });
copyFileSync('../app.html', 'www/index.html');
copyFileSync('../jojo.js', 'www/jojo.js');
console.log('web app copied to www/');
