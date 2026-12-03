export const HOUSING_CONNECTOR_URL = "https://www.tolley.io/api/property-mcp";
export const HOUSING_CONNECT_GUIDE = "https://www.tolley.io/housing/agents";
export const HOUSING_CONNECTOR_NAME = "T-Agent Property Facts";
export const HOUSING_STARTER_PROMPT = "Use T-Agent Property Facts to help me find a home. First ask my preferred area, budget, bedrooms, and the places I travel to regularly. Then search matching homes, show the listing sources and dates, and help me compare estimated monthly costs. Include how I can contact Jared about a home.";

export const housingAiApps = [
  {
    id: "chatgpt", name: "ChatGPT", mark: "C", setupUrl: "https://chatgpt.com/plugins",
    guideUrl: "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    availability: "Set up on ChatGPT web. OpenAI documents read-only custom connections for Pro, and broader MCP support for Business and Enterprise/Edu with workspace permissions. If Add custom MCP server is missing, check your plan or ask your administrator.",
    steps: ["Open Plugins, select +, then Add custom MCP server.", "Enter the connection name and server address above. Choose OAuth. If asked how to register, choose automatic / dynamic registration (DCR), not a manually supplied client ID.", "Review ChatGPT’s warning and create the plugin. Complete the Tolley sign-in when asked. Install the resulting plugin, then select it with @ in a new chat."],
  },
  {
    id: "claude", name: "Claude", mark: "Cl", setupUrl: "https://claude.ai/customize/connectors",
    guideUrl: "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    availability: "Set up on the web or desktop. Claude Free includes one custom connector; paid plans also support them. Organization permissions may apply.",
    steps: ["Open Connectors, then Add → Custom → Web. Some versions say Add custom connector.", "Enter the name and server address above. Choose Sign in now, then Register automatically if asked about an OAuth client.", "Complete the Tolley sign-in and approve access. Return to Claude and enable the connector for your conversation."],
  },
  {
    id: "gemini", name: "Gemini", mark: "G", setupUrl: "https://gemini.google.com/apps",
    guideUrl: "https://support.google.com/gemini/answer/17209137?hl=en",
    availability: "Set up in a computer browser, then use it on web or mobile. Google currently requires a personal US account, age 18+, English, and History turned on.",
    steps: ["Open Settings → Connected Apps. If needed, first open Personal Intelligence.", "Under Custom apps, add the server address above and select Next.", "Follow the sign-in prompt, approve the connection, and enable the custom app when chatting about homes."],
  },
  {
    id: "grok", name: "Grok", mark: "X", setupUrl: "https://grok.com/connectors",
    guideUrl: "https://docs.grok.com/grok/connectors",
    availability: "Use the web connection settings. Grok documents custom connectors for its users; business accounts may need an administrator to add one first.",
    steps: ["Open Connectors → New Connector → Custom.", "Enter the server address above and follow Grok’s authentication prompts.", "Complete the Tolley sign-in, approve access, and select the connector in your conversation. If Grok asks for credentials you do not have, use the connection-help options below."],
  },
  {
    id: "perplexity", name: "Perplexity", mark: "P", setupUrl: "https://www.perplexity.ai/computer/plugins",
    guideUrl: "https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors",
    availability: "Custom remote connectors are available on Pro, Max, and Enterprise. Organization settings can restrict who may add them.",
    steps: ["Open Plugins → Add custom → Add MCP connector, then choose Remote.", "Enter the name and server address above. Choose OAuth with automatic client registration if offered.", "Complete the Tolley sign-in and approve access, then select the connector for your home-search conversation."],
  },
] as const;

export function housingGuideLink(app?: string) {
  return housingAiApps.some(provider => provider.id === app)
    ? `${HOUSING_CONNECT_GUIDE}?app=${app}` : HOUSING_CONNECT_GUIDE;
}

export function housingInvite(app?: string) {
  return `Explore Kansas City homes with the AI app you already use. Choose your app and follow the short setup here: ${housingGuideLink(app)}\n\nUse your own email to sign in, then approve the read-only connection. Ask about homes, estimated monthly costs, and the places you travel to. You can call Jared at 913-283-3826 for help.`;
}
