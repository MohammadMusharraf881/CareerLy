import { initDatabase } from './db/database.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);

initDatabase();
const app = createApp();

app.listen(PORT, () => {
  console.log(`Careerly API server listening on http://localhost:${PORT}`);
});
