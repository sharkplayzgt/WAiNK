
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
        error: "GEMINI_API_KEY is missing from Vercel."
      });
    }

    // Accept common image property names.
    const body = req.body || {};

    let image =
      body.image ||
      body.imageBase64 ||
      body.photo ||
      body.frame;

    if (!image) {
      return res.status(400).json({
        error: "No vehicle image was received."
      });
    }

    // Remove data URL prefix if the frontend sends one.
    let mimeType = "image/jpeg";

    if (typeof image === "string") {
      const match = image.match(
        /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/
      );

      if (match) {
        mimeType = match[1];
        image = match[2];
      }
    }

    const prompt = `
You are WAiNK, an advanced fictional vehicle scanning system.

Analyze the vehicle in the supplied photograph.

Return ONLY valid JSON. Do not use Markdown or code fences.

Use this exact structure:

{
  "vehicle_found": true,
  "make": "Vehicle manufacturer",
  "model": "Vehicle model",
  "year": 2022,
  "trim": "Vehicle trim",
  "lights_on": false,
  "lock_status": "LOCKED",
  "tracker_status": "ADVANCED",
  "horsepower": "300 HP",
  "zero_to_sixty": "5.2 seconds",
  "top_speed": "155 MPH",
  "condition": "Excellent",
  "rarity": "Uncommon",
  "market_value": "$25,000",
  "trade_in_value": "$21,000",
  "alarm_status": "ACTIVE",
  "description": "Short vehicle description"
}

RULES:

1. Identify the make, model, year, and trim using
   visible vehicle details.

2. Determine whether the vehicle lights appear to be on.
   If lights are on, lock_status must be UNLOCKED.
   If lights are off, lock_status must be LOCKED.

3. Determine tracker_status using the estimated year:
   Before 2015 = NONE
   2015 through 2019 = STANDARD
   2020 or newer = ADVANCED

4. Provide reasonable estimated vehicle specifications
   and values when possible.

5. If no vehicle is visible, set vehicle_found to false
   and explain that in description.

6. Return a single JSON object with all requested fields.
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
      console.error("Gemini API error:", result);

      return res.status(response.status).json({
        error:
          result.error?.message ||
          "Gemini vehicle analysis failed."
      });
    }

    // Get the model's generated text.
    let output = result.output_text || "";

    if (!output && Array.isArray(result.output)) {
      output = result.output
        .flatMap(item => item.content || [])
        .filter(item => item.type === "text")
        .map(item => item.text || "")
        .join("\n");
    }

    if (!output) {
      return res.status(500).json({
        error: "Gemini returned an empty response."
      });
    }

    // Remove accidental Markdown formatting.
    output = output
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const vehicle = JSON.parse(output);

    return res.status(200).json(vehicle);

  } catch (error) {
    console.error("WAiNK analysis error:", error);

    return res.status(500).json({
      error: error.message || "Vehicle scanning failed."
    });
  }
}
