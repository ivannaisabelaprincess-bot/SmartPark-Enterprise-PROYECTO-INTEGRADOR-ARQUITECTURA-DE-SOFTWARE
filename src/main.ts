import "dotenv/config";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const app = createApp();

app.listen(port, () => {
  console.log(`SmartPark Enterprise (Hexagonal) disponible en http://localhost:${port}`);
});
