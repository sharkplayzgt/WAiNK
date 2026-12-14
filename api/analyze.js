
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "GEMINI_API_KEY is missing from Vercel environment variables."
      });
    }

    const { imageBase64, mimeType = "image/jpeg" } = req.body || {};

    if (!imageBase64) {
      return res.status(400).json({ error: "No image was received." });
    }

    const prompt = `
Identify the main vehicle in this image.

If there is no clearly visible vehicle, return:
{"vehicle_found": false}

Otherwise return ONLY one valid JSON object with these exact fields:

{
  "vehicle_found": true,
  "model_year": 0,
  "make": "string",
  "model": "string",
  "trim": "string",
  "body_style": "string",
  "lights_on": false,
  "condition_percent": 0,
  "rarity_tier": "string",
  "market_value_usd": 0,
  "trade_in_value_usd": 0,
  "engine_powertrain": "string",
  "horsepower": 0,
  "torque_lb_ft": 0,
  "zero_to_60_seconds": 0,
  "drivetrain": "string"
}

Rules:
- Estimate the model year, make, model, trim, and specifications.
- Use your best estimate when exact details cannot be determined.
- Do not invent visible features with certainty.
- lights_on is true only when the vehicle's exterior lights are visibly illuminated.
- condition_percent is an estimate from 0 to 100.
- rarity_tier should be COMMON, UNCOMMON, RARE, or VERY RARE.
- Values must be numbers, not strings.
- Use 0 when a specification cannot reasonably be estimated.
- Do not include Markdown or explanations.
`;

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          model: "gemini-3.5-flash-lite",
          store: false,
          input: [
            {
              type: "text",
              text: prompt
            },
            {
              type: "image",
              data: imageBase64.replace(/^data:image\/[^;]+;base64,/, ""),
              mime_type: mimeType
            }
          ]
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", result);
      return res.status(response.status).json({
        error: result.error?.message || "Gemini could not analyze the image."
      });
    }

    let outputText = result.output_text || "";

    if (!outputText && Array.isArray(result.steps)) {
      for (const step of result.steps) {
        if (step.type === "model_output") {
          if (typeof step.content === "string") {
            outputText += step.content;
          } else if (Array.isArray(step.content)) {
            outputText += step.content
              .filter(part => part.type === "text")
              .map(part => part.text || "")
              .join("");
          }
        }
      }
    }

    if (!outputText) {
      console.error("Gemini returned no text:", result);
      return res.status(500).json({
        error: "Gemini returned an empty response. Try scanning again."
      });
    }

    const cleaned = outputText
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");

    if (start === -1 || end === -1) {
      return res.status(500).json({
        error: "Gemini returned an unreadable vehicle report."
      });
    }

    const vehicle = JSON.parse(cleaned.slice(start, end + 1));

    if (!vehicle.vehicle_found) {
      return res.status(200).json({ vehicle_found: false });
    }

    return res.status(200).json({
      vehicle_found: true,
      model_year: Number(vehicle.model_year) || 0,
      make: vehicle.make || "Unknown",
      model: vehicle.model || "Unknown",
      trim: vehicle.trim || "Unknown",
      body_style: vehicle.body_style || "Unknown",
      lights_on: vehicle.lights_on === true,
      condition_percent: Number(vehicle.condition_percent) || 0,
      rarity_tier: vehicle.rarity_tier || "UNKNOWN",
      market_value_usd: Number(vehicle.market_value_usd) || 0,
      trade_in_value_usd: Number(vehicle.trade_in_value_usd) || 0,
      engine_powertrain: vehicle.engine_powertrain || "Unknown",
      horsepower: Number(vehicle.horsepower) || 0,
      torque_lb_ft: Number(vehicle.torque_lb_ft) || 0,
      zero_to_60_seconds: Number(vehicle.zero_to_60_seconds) || 0,
      drivetrain: vehicle.drivetrain || "Unknown"
    });
  } catch (error) {
    console.error("VYRO server error:", error);

    return res.status(500).json({
      error: error.message || "Something went wrong analyzing the vehicle."
    });
  }
}
