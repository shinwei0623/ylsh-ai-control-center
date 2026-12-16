import { officeResponse } from "../office-app/board.mjs";

export default async function handler(req, res) {
  const result = await officeResponse(req);
  res.setHeader("cache-control", "private, no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.status(result.status).json(result.body);
}
