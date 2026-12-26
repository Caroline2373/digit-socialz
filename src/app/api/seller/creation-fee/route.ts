// Seller stores removed completely in v28. Historical data/backend preserved.
const gone = () => Response.json({ error: "This section is no longer available." }, { status: 410, headers: { "Cache-Control": "no-store" } });
export const GET = gone;
export const POST = gone;
export const PUT = gone;
export const PATCH = gone;
export const DELETE = gone;
