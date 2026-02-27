import express from "express";
import accountRoutes from "./routes/accounts";
import projectionRoutes from "./routes/projections";
const app = express();
app.use(express.json());

app.get("/health", (req, res) => {
  res.status(200).send("OK");
});

// mount routes
app.use("/api/accounts", accountRoutes);
app.use("/api/projections", projectionRoutes);
const PORT = Number(process.env.API_PORT) || 8080;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});