
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "GEMINI_API_KEY is missing in Vercel."
      });
    }

    // Match the exact properties sent by your src.jsx.
    const body = req.body || {};

    let imageBase64 =
      body.imageBase64 ||
      body.image ||
      body.photo ||
      body.frame;

    const mimeType = body.mimeType || "image/jpeg";

    if (!imageBase64) {
      return res.status(400).json({
        error: "No image received from WAiNK."
      });
    }

    // Remove data URL prefix if one is included.
    if (imageBase64.startsWith("data:")) {
      imageBase64 = imageBase64.split(",")[1];
    }

    const prompt = `
You are WAiNK, an advanced fictional vehicle identification system.

Analyze the attached vehicle photograph.

Return ONLY one valid JSON object.
Do not use Markdown or code fences.

Use EXACTLY these property names:

{
  "vehicle_found": true,
  "make": "Toyota",
  "model": "Camry",
  "model_year": 2022,
  "trim": "SE",
  "body_style": "Sedan",
  "lights_on": false,
  "condition_percent": 94,
  "rarity_tier": "COMMON",
  "market_value_usd": 25000,
  "trade_in_value_usd": 21000,
  "engine_powertrain": "2.5L 4-Cylinder",
  "horsepower": 203,
  "torque_lb_ft": 184,
  "zero_to_60_seconds": 7.5,
  "drivetrain": "FWD",
  "alarmed": true
}

IMPORTANT INSTRUCTIONS:

VEHICLE IDENTIFICATION:
Identify the vehicle's make, model, model year, trim and body style.

CONDITION:
Estimate exterior condition from visible appearance.
Return a number from 0 to 100.

RARITY:
Choose one:
COMMON, UNCOMMON, RARE, VERY RARE, EXTREMELY RARE.

VALUES:
Return market_value_usd and trade_in_value_usd
as numbers only, without dollar signs.
Estimate based on the identified vehicle.

POWERTRAIN:
Identify the engine or powertrain.
Include horsepower and torque_lb_ft as numbers.
Estimate zero_to_60_seconds as a number.

DRIVETRAIN:
Use one of:
FWD, RWD, AWD, 4WD, UNKNOWN.

LIGHTS:
Set lights_on to true only when vehicle lights
are visibly illuminated.
Otherwise false.

ALARM:
Return alarmed as a boolean.

IMPORTANT:
- Include EVERY property listed above.
- Never leave properties out.
- Use reasonable estimates when exact specifications
  cannot be identified.
- Do not return null or empty strings.
- If no vehicle is visible, set vehicle_found to false.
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
          input: [
            {
              type: "text",
              text: prompt
            },
            {
              type: "image",
              data: imageBase64,
              mime_type: mimeType
            }
          ],
          store: false
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", result);

      return res.status(response.status).json({
        error:
          result.error?.message ||
          "Gemini vehicle analysis failed."
      });
    }

    // Extract generated text from Interactions API.
    let output = result.output_text || "";

    if (!output && Array.isArray(result.steps)) {
      for (const step of result.steps) {
        if (step.type === "model_output") {
          for (const item of step.content || []) {
            if (item.type === "text") {
              output += item.text || "";
            }
          }
        }
      }
    }

    if (!output.trim()) {
      console.error("Gemini response:", result);

      return res.status(502).json({
        error: "Gemini returned an empty response."
      });
    }

    output = output
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const firstBrace = output.indexOf("{");
    const lastBrace = output.lastIndexOf("}");

    if (firstBrace < 0 || lastBrace < firstBrace) {
      return res.status(502).json({
        error: "Gemini returned invalid vehicle data."
      });
    }

    const car = JSON.parse(
      output.slice(firstBrace, lastBrace + 1)
    );

    if (car.vehicle_found === false) {
      return res.status(200).json({
        vehicle_found: false
      });
    }

    // Return the exact field names your frontend expects.
    const vehicle = {
      vehicle_found: true,
      make: car.make || "Unknown",
      model: car.model || "Unknown",
      model_year: Number(car.model_year) || 0,
      trim: car.trim || "Unknown",
      body_style: car.body_style || "Unknown",

      lights_on: car.lights_on === true,

      condition_percent:
        Number(car.condition_percent) || 0,

      rarity_tier: car.rarity_tier || "UNCOMMON",

      market_value_usd:
        Number(car.market_value_usd) || 0,

      trade_in_value_usd:
        Number(car.trade_in_value_usd) || 0,

      engine_powertrain:
        car.engine_powertrain || "Unknown",

      horsepower: Number(car.horsepower) || 0,

      torque_lb_ft: Number(car.torque_lb_ft) || 0,

      zero_to_60_seconds:
        Number(car.zero_to_60_seconds) || 0,

      drivetrain: car.drivetrain || "UNKNOWN",

      alarmed: car.alarmed === true
    };

    return res.status(200).json(vehicle);

  } catch (error) {
    console.error("WAiNK backend error:", error);

    return res.status(500).json({
      error: error.message || "Vehicle analysis failed."
    });
  }
}
