
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Missing GEMINI_API_KEY in Vercel."
      });
    }

    const body = req.body || {};

    let image =
      body.image ||
      body.imageBase64 ||
      body.photo ||
      body.frame;

    if (!image || typeof image !== "string") {
      return res.status(400).json({
        error: "No valid image received."
      });
    }

    let mimeType = "image/jpeg";

    const match = image.match(
      /^data:(image\/[^;]+);base64,(.+)$/s
    );

    if (match) {
      mimeType = match[1];
      image = match[2];
    }

    const prompt = `
You are WAiNK, a fictional advanced vehicle scanning system.

Analyze the vehicle in this photograph.

Return ONLY a valid JSON object with these fields:

{
  "vehicle_found": true,
  "make": "Toyota",
  "model": "Camry",
  "year": 2022,
  "trim": "SE",
  "lights_on": false,
  "lock_status": "LOCKED",
  "tracker_status": "ADVANCED",
  "horsepower": "203 HP",
  "zero_to_sixty": "7.5 seconds",
  "top_speed": "135 MPH",
  "condition": "Excellent",
  "rarity": "Common",
  "market_value": "$25,000",
  "trade_in_value": "$21,000",
  "alarm_status": "ACTIVE",
  "description": "Vehicle description"
}

RULES:

- Identify the visible vehicle.
- Estimate its year, make, model and trim.
- If its lights are visibly on, lock_status is UNLOCKED.
- If its lights are off, lock_status is LOCKED.
- Before 2015: tracker_status NONE.
- 2015-2019: tracker_status STANDARD.
- 2020 or newer: tracker_status ADVANCED.
- Estimate specifications and values.
- Do not invent certainty when details cannot be determined.
- If no vehicle is visible, vehicle_found must be false.
- Return JSON only.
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
              data: image,
              mime_type: mimeType
            }
          ],
          store: false
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Gemini error:", result);

      return res.status(response.status).json({
        error:
          result.error?.message ||
          "Gemini request failed."
      });
    }

    // Read the actual Interactions API response.
    let output = result.output_text || "";

    if (!output && Array.isArray(result.steps)) {
      for (const step of result.steps) {
        if (
          step.type === "model_output" &&
          Array.isArray(step.content)
        ) {
          output += step.content
            .filter(item => item.type === "text")
            .map(item => item.text || "")
            .join("\n");
        }
      }
    }

    if (!output.trim()) {
      console.error(
        "Gemini returned no text:",
        JSON.stringify(result)
      );

      return res.status(502).json({
        error: "Gemini returned no text.",
        status: result.status || "unknown"
      });
    }

    output = output
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const start = output.indexOf("{");
    const end = output.lastIndexOf("}");

    if (start === -1 || end === -1) {
      return res.status(502).json({
        error: "Gemini did not return valid JSON.",
        response: output
      });
    }

    const vehicle = JSON.parse(
      output.substring(start, end + 1)
    );

    return res.status(200).json(vehicle);

  } catch (error) {
    console.error("WAiNK error:", error);

    return res.status(500).json({
      error: error.message || "Vehicle analysis failed."
    });
  }
}
