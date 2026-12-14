
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST required" });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Gemini API key is not configured"
      });
    }

    const image = req.body.image || req.body.imageBase64;
    const mimeType = req.body.mimeType || "image/jpeg";

    if (!image) {
      return res.status(400).json({
        error: "No vehicle image supplied"
      });
    }

    const imageData = image.replace(
      /^data:image\/[^;]+;base64,/,
      ""
    );

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + apiKey,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [{
            parts: [
              {
                text: `Analyze this real-world vehicle photograph.

Return JSON only with these fields:
manufacturer, model, trim, model_year,
lights_on, condition_percent,
market_value_usd, registration_fee_usd,
trade_in_value_usd, engine, horsepower,
torque_lb_ft, zero_to_sixty_seconds,
drivetrain, body_style, rarity.

Use null for details you cannot reliably identify.
Do not invent an exact year or trim.
Label all financial figures as estimates.
Do not provide instructions for bypassing vehicle security.
`
              },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: imageData
                }
              }
            ]
          }],
          generationConfig: {
            responseMimeType: "application/json"
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error?.message || "Gemini request failed"
      );
    }

    const text = result.candidates[0].content.parts
      .find(p => p.text)?.text;

    return res.status(200).json(JSON.parse(text));

  } catch (error) {
    return res.status(500).json({
      error: error.message || "Vehicle analysis failed"
    });
  }
}
