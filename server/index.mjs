import 'dotenv/config';
import { createApp, DEFAULT_BASE_URL, DEFAULT_MODEL } from './app.mjs';

const port = Number.parseInt(process.env.PORT ?? '8787', 10);
const app = createApp();

app.listen(port, '0.0.0.0', () => {
  const configured = Boolean(process.env.ZAI_API_KEY);
  console.log(`SaafSaans server listening on http://localhost:${port}`);
  console.log(
    configured
      ? `Model proxy ready: ${process.env.ZAI_MODEL ?? DEFAULT_MODEL} at ${process.env.ZAI_API_BASE ?? DEFAULT_BASE_URL}`
      : 'No ZAI_API_KEY set: the chat will fall back to the on-device engine.',
  );
});
