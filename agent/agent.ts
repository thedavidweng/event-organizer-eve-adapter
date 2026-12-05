import { defineAgent } from "eve";

export default defineAgent({
  defaultTools: false,
  model: "nvidia/nemotron-3.5-lightning-free",
  reasoning: "low",
});
