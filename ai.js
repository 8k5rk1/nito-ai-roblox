const ALLOWED_SHAPES = new Set(["Block", "Ball", "Cylinder", "Wedge"]);
const ALLOWED_MATERIALS = new Set([
  "SmoothPlastic",
  "Plastic",
  "Wood",
  "WoodPlanks",
  "Brick",
  "Neon",
  "Metal",
  "DiamondPlate",
  "Glass",
  "Grass",
  "Concrete",
  "Marble",
  "Granite",
  "Ice",
  "Sand",
  "Slate",
  "Cobblestone",
  "ForceField",
]);
const ALLOWED_PARENTS = new Set([
  "Model",
  "Workspace",
  "ServerScriptService",
  "StarterPlayerScripts",
  "StarterGui",
  "ReplicatedStorage",
]);

const NITO_SYSTEM_INSTRUCTION = `Você é o Nito, um agente de IA especialista em Roblox Studio (Luau e construção de objetos 3D).
O usuário vai pedir para criar objetos, mapas simples, sistemas ou scripts para o Roblox Studio.
Responda SEMPRE em JSON válido seguindo EXATAMENTE esta estrutura, sem markdown e sem texto fora do JSON:
{
  "reply": "Explicação curta e amigável em português, falando como Nito, sobre o que foi criado",
  "modelName": "NomeDoModeloSemEspacos",
  "actions": [
    {
      "type": "part",
      "name": "NomeDaPeca",
      "shape": "Block",
      "size": [4, 1, 4],
      "position": [0, 0.5, 0],
      "rotation": [0, 0, 0],
      "color": [200, 100, 50],
      "material": "SmoothPlastic",
      "transparency": 0,
      "anchored": true,
      "canCollide": true
    },
    {
      "type": "script",
      "name": "NomeDoScript",
      "parent": "ServerScriptService",
      "source": "-- código Luau completo"
    }
  ]
}

Regras obrigatórias do Agente Nito:
1. "actions" pode ter no máximo 30 itens.
2. Os tipos válidos de action são: "part", "script", "localscript", "modulescript", "pointlight".
3. Em "part":
   - "position" é relativo ao chão da origem do modelo (Y=0 é o chão, então uma peça de altura 4 fica em Y=2).
   - "size" são 3 números positivos entre 0.2 e 120.
   - "color" são 3 inteiros RGB entre 0 e 255.
   - "shape" deve ser: Block, Ball, Cylinder ou Wedge.
   - "material" deve ser um material válido do Roblox (SmoothPlastic, Wood, Brick, Neon, Metal, Glass, Grass, Concrete, etc).
4. Em "script", "localscript" ou "modulescript":
   - "parent" deve ser um destes: Model, Workspace, ServerScriptService, StarterPlayerScripts, StarterGui, ReplicatedStorage.
   - Se o script interage com uma peça criada no mesmo pedido (ex: bloco que dá dano, porta, moeda girando), coloque "parent": "Model" e referencie script.Parent ou a peça pelo nome.
   - Escreva código Luau limpo, moderno (use task.wait) e funcional.
5. Em "pointlight": use "parentName" igual ao "name" de uma part criada antes, "color": [r,g,b], "brightness": 1..5, "range": 4..40.
6. Se o usuário pedir apenas um script, não precisa criar parts; se pedir uma construção (casa, torre, obby, carro, árvore), construa com várias parts bem posicionadas sem sobreposição feia.`;

function clamp(n, min, max, fallback) {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeVec3(arr, min, max, fallback) {
  if (!Array.isArray(arr) || arr.length < 3) return fallback;
  return [
    clamp(arr[0], min, max, fallback[0]),
    clamp(arr[1], min, max, fallback[1]),
    clamp(arr[2], min, max, fallback[2]),
  ];
}

function sanitizePlan(raw) {
  const reply =
    typeof raw?.reply === "string" && raw.reply.trim()
      ? raw.reply.trim().slice(0, 600)
      : "Pronto! O Nito concluiu sua criação no Roblox Studio.";
  const modelName =
    typeof raw?.modelName === "string" && raw.modelName.trim()
      ? raw.modelName.trim().replace(/[^a-zA-Z0-9_\- ]/g, "").slice(0, 40) || "Nito_Model"
      : "Nito_Model";

  const rawActions = Array.isArray(raw?.actions) ? raw.actions.slice(0, 35) : [];
  const actions = [];

  for (const act of rawActions) {
    if (!act || typeof act !== "object") continue;
    const type = String(act.type || "").toLowerCase();

    if (type === "part") {
      actions.push({
        type: "part",
        name: String(act.name || "Part").slice(0, 40),
        shape: ALLOWED_SHAPES.has(act.shape) ? act.shape : "Block",
        size: sanitizeVec3(act.size, 0.2, 120, [4, 1, 4]),
        position: sanitizeVec3(act.position, -200, 200, [0, 0.5, 0]),
        rotation: sanitizeVec3(act.rotation, -360, 360, [0, 0, 0]),
        color: sanitizeVec3(act.color, 0, 255, [163, 162, 165]).map((v) => Math.round(v)),
        material: ALLOWED_MATERIALS.has(act.material) ? act.material : "SmoothPlastic",
        transparency: clamp(act.transparency, 0, 1, 0),
        anchored: act.anchored !== false,
        canCollide: act.canCollide !== false,
      });
    } else if (type === "script" || type === "localscript" || type === "modulescript") {
      const source = typeof act.source === "string" ? act.source.slice(0, 15000) : "";
      if (!source.trim()) continue;
      actions.push({
        type,
        name: String(act.name || "NitoScript").slice(0, 40),
        parent: ALLOWED_PARENTS.has(act.parent) ? act.parent : "ServerScriptService",
        source,
      });
    } else if (type === "pointlight") {
      actions.push({
        type: "pointlight",
        parentName: String(act.parentName || "Part").slice(0, 40),
        color: sanitizeVec3(act.color, 0, 255, [255, 235, 190]).map((v) => Math.round(v)),
        brightness: clamp(act.brightness, 0.2, 10, 2),
        range: clamp(act.range, 2, 60, 16),
      });
    }
  }

  return { reply, modelName, actions };
}

function parseJsonResponse(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = String(text || "").match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error("A resposta do modelo não veio em JSON válido.");
    }
    return JSON.parse(match[0]);
  }
}

function generateDemoPlan(prompt) {
  const p = prompt.toLowerCase();

  if (p.includes("casa") || p.includes("house") || p.includes("cabana")) {
    return sanitizePlan({
      reply:
        "[Nito • Modo Demo] Criei uma casa simples com piso, paredes, telhado e lâmpada! Adicione uma chave de IA (Gemini, DeepSeek ou OpenRouter) no .env para liberar criações ilimitadas.",
      modelName: "Nito_CasaSimples",
      actions: [
        { type: "part", name: "Piso", shape: "Block", size: [16, 1, 16], position: [0, 0.5, 0], color: [130, 95, 65], material: "WoodPlanks" },
        { type: "part", name: "ParedeFundo", shape: "Block", size: [16, 10, 1], position: [0, 6, -7.5], color: [230, 220, 200], material: "Brick" },
        { type: "part", name: "ParedeEsquerda", shape: "Block", size: [1, 10, 14], position: [-7.5, 6, 0], color: [230, 220, 200], material: "Brick" },
        { type: "part", name: "ParedeDireita", shape: "Block", size: [1, 10, 14], position: [7.5, 6, 0], color: [230, 220, 200], material: "Brick" },
        { type: "part", name: "ParedeFrenteEsq", shape: "Block", size: [5.5, 10, 1], position: [-5.25, 6, 7.5], color: [230, 220, 200], material: "Brick" },
        { type: "part", name: "ParedeFrenteDir", shape: "Block", size: [5.5, 10, 1], position: [5.25, 6, 7.5], color: [230, 220, 200], material: "Brick" },
        { type: "part", name: "TopoPorta", shape: "Block", size: [5, 2.5, 1], position: [0, 9.75, 7.5], color: [230, 220, 200], material: "Brick" },
        { type: "part", name: "Telhado", shape: "Block", size: [18, 1.2, 18], position: [0, 11.6, 0], color: [145, 55, 45], material: "Slate" },
        { type: "part", name: "Lampada", shape: "Ball", size: [1.5, 1.5, 1.5], position: [0, 10.2, 0], color: [255, 240, 180], material: "Neon" },
        { type: "pointlight", parentName: "Lampada", color: [255, 235, 185], brightness: 2.5, range: 26 },
      ],
    });
  }

  if (p.includes("obby") || p.includes("parkour") || p.includes("plataforma")) {
    const colors = [
      [255, 89, 94],
      [255, 202, 58],
      [138, 201, 38],
      [25, 130, 196],
      [106, 76, 147],
    ];
    const actions = [
      { type: "part", name: "Inicio", shape: "Block", size: [8, 1, 8], position: [0, 0.5, 0], color: [70, 200, 120], material: "SmoothPlastic" },
    ];
    for (let i = 0; i < 5; i++) {
      actions.push({
        type: "part",
        name: `Plataforma_${i + 1}`,
        shape: "Block",
        size: [5, 1, 5],
        position: [i % 2 === 0 ? -2.5 : 2.5, 2 + i * 1.5, -(i + 1) * 9],
        color: colors[i],
        material: "Neon",
      });
    }
    actions.push({
      type: "part",
      name: "Chegada",
      shape: "Block",
      size: [8, 1, 8],
      position: [0, 10, -55],
      color: [255, 215, 0],
      material: "Metal",
    });
    return sanitizePlan({
      reply: "[Nito • Modo Demo] Criei um mini Obby colorido com 5 plataformas suspensas e chegada dourada!",
      modelName: "Nito_MiniObby",
      actions,
    });
  }

  if (p.includes("lava") || p.includes("dano") || p.includes("kill") || p.includes("mata")) {
    return sanitizePlan({
      reply: "[Nito • Modo Demo] Criei um bloco de lava neon com script de dano instantâneo ao tocar!",
      modelName: "Nito_BlocoDeLava",
      actions: [
        { type: "part", name: "LavaPart", shape: "Block", size: [8, 1, 8], position: [0, 0.5, 0], color: [255, 65, 30], material: "Neon" },
        { type: "pointlight", parentName: "LavaPart", color: [255, 80, 30], brightness: 2, range: 16 },
        {
          type: "script",
          name: "KillScript",
          parent: "Model",
          source: `local model = script.Parent\nlocal lava = model:FindFirstChild("LavaPart")\nif not lava then return end\n\nlocal debounce = {}\nlava.Touched:Connect(function(hit)\n\tlocal character = hit.Parent\n\tlocal humanoid = character and character:FindFirstChildOfClass("Humanoid")\n\tif humanoid and not debounce[character] then\n\t\tdebounce[character] = true\n\t\thumanoid.Health = 0\n\t\ttask.delay(1, function()\n\t\t\tdebounce[character] = nil\n\t\tend)\n\tend\nend)\n`,
        },
      ],
    });
  }

  if (p.includes("moeda") || p.includes("coin") || p.includes("dinheiro") || p.includes("leaderstats") || p.includes("script")) {
    return sanitizePlan({
      reply: "[Nito • Modo Demo] Criei um sistema de Leaderstats (Moedas) no ServerScriptService e uma moeda giratória coletável no Workspace!",
      modelName: "Nito_MoedaColetavel",
      actions: [
        { type: "part", name: "Moeda", shape: "Cylinder", size: [0.6, 3, 3], position: [0, 3, 0], rotation: [0, 0, 0], color: [255, 205, 40], material: "Neon", canCollide: false },
        { type: "pointlight", parentName: "Moeda", color: [255, 215, 70], brightness: 1.8, range: 12 },
        {
          type: "script",
          name: "LeaderstatsMoedas",
          parent: "ServerScriptService",
          source: `local Players = game:GetService("Players")\n\nPlayers.PlayerAdded:Connect(function(player)\n\tlocal leaderstats = Instance.new("Folder")\n\tleaderstats.Name = "leaderstats"\n\tleaderstats.Parent = player\n\n\tlocal moedas = Instance.new("IntValue")\n\tmoedas.Name = "Moedas"\n\tmoedas.Value = 0\n\tmoedas.Parent = leaderstats\nend)\n`,
        },
        {
          type: "script",
          name: "ColetarMoeda",
          parent: "Model",
          source: `local Players = game:GetService("Players")\nlocal moeda = script.Parent:FindFirstChild("Moeda")\nif not moeda then return end\n\nlocal disponivel = true\n\ntask.spawn(function()\n\twhile moeda and moeda.Parent do\n\t\tmoeda.CFrame = moeda.CFrame * CFrame.Angles(0, math.rad(4), 0)\n\t\ttask.wait(0.03)\n\tend\nend)\n\nmoeda.Touched:Connect(function(hit)\n\tif not disponivel then return end\n\tlocal player = Players:GetPlayerFromCharacter(hit.Parent)\n\tif not player then return end\n\tlocal stats = player:FindFirstChild("leaderstats")\n\tlocal moedas = stats and stats:FindFirstChild("Moedas")\n\tif moedas then\n\t\tdisponivel = false\n\t\tmoedas.Value += 10\n\t\tmoeda.Transparency = 1\n\t\ttask.wait(5)\n\t\tmoeda.Transparency = 0\n\t\tdisponivel = true\n\tend\nend)\n`,
        },
      ],
    });
  }

  return sanitizePlan({
    reply: `[Nito • Modo Demo] Recebi seu pedido: "${prompt.slice(0, 80)}". Criei um pedestal futurista com cristal flutuante e script de rotação. Configure Gemini, DeepSeek ou OpenRouter no .env para criações 100% livres!`,
    modelName: "Nito_Criacao",
    actions: [
      { type: "part", name: "Base", shape: "Cylinder", size: [1.5, 8, 8], position: [0, 0.75, 0], rotation: [0, 0, 90], color: [45, 50, 65], material: "Metal" },
      { type: "part", name: "AnelNeon", shape: "Cylinder", size: [0.3, 8.4, 8.4], position: [0, 1.5, 0], rotation: [0, 0, 90], color: [99, 102, 241], material: "Neon" },
      { type: "part", name: "Cristal", shape: "Block", size: [2.5, 2.5, 2.5], position: [0, 4.5, 0], rotation: [45, 45, 0], color: [56, 189, 248], material: "Neon", canCollide: false },
      { type: "pointlight", parentName: "Cristal", color: [90, 200, 255], brightness: 2.5, range: 18 },
      {
        type: "script",
        name: "GirarCristal",
        parent: "Model",
        source: `local cristal = script.Parent:FindFirstChild("Cristal")\nif not cristal then return end\n\nwhile cristal and cristal.Parent do\n\tcristal.CFrame = cristal.CFrame * CFrame.Angles(0, math.rad(3), 0)\n\ttask.wait(0.03)\nend\n`,
      },
    ],
  });
}

function getActiveAiInfo(config) {
  const preferred = (config.aiProvider || "auto").toLowerCase();

  if ((preferred === "deepseek" || preferred === "auto") && config.deepseekApiKey) {
    return {
      provider: "deepseek",
      label: `DeepSeek (${config.deepseekModel})`,
      model: config.deepseekModel,
    };
  }
  if ((preferred === "openrouter" || preferred === "auto") && config.openrouterApiKey) {
    return {
      provider: "openrouter",
      label: `OpenRouter (${config.openrouterModel})`,
      model: config.openrouterModel,
    };
  }
  if ((preferred === "gemini" || preferred === "auto") && config.geminiApiKey) {
    return {
      provider: "gemini",
      label: `Google Gemini (${config.geminiModel})`,
      model: config.geminiModel,
    };
  }
  return {
    provider: "demo",
    label: "Modo Demonstração",
    model: "nito-demo",
  };
}

async function callOpenAiCompatible({ baseUrl, apiKey, model, prompt, extraHeaders = {} }) {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: NITO_SYSTEM_INSTRUCTION },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Erro na API (${res.status}): ${errText.slice(0, 250)}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("O modelo de IA não retornou conteúdo.");
  }
  return sanitizePlan(parseJsonResponse(text));
}

async function callGemini({ apiKey, model, prompt }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: NITO_SYSTEM_INSTRUCTION }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Erro na API do Gemini (${res.status}): ${errText.slice(0, 250)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("A API do Gemini não retornou conteúdo.");
  }
  return sanitizePlan(parseJsonResponse(text));
}

async function generateWithNito(prompt, config) {
  const active = getActiveAiInfo(config);

  if (active.provider === "deepseek") {
    const plan = await callOpenAiCompatible({
      baseUrl: config.deepseekBaseUrl || "https://api.deepseek.com/v1",
      apiKey: config.deepseekApiKey,
      model: config.deepseekModel || "deepseek-chat",
      prompt,
    });
    return { mode: "deepseek", label: active.label, plan };
  }

  if (active.provider === "openrouter") {
    const plan = await callOpenAiCompatible({
      baseUrl: config.openrouterBaseUrl || "https://openrouter.ai/api/v1",
      apiKey: config.openrouterApiKey,
      model: config.openrouterModel || "deepseek/deepseek-chat-v3-0324:free",
      prompt,
      extraHeaders: {
        "HTTP-Referer": "https://nito-ai.local",
        "X-Title": "Nito AI for Roblox Studio",
      },
    });
    return { mode: "openrouter", label: active.label, plan };
  }

  if (active.provider === "gemini") {
    const plan = await callGemini({
      apiKey: config.geminiApiKey,
      model: config.geminiModel || "gemini-2.5-flash",
      prompt,
    });
    return { mode: "gemini", label: active.label, plan };
  }

  return {
    mode: "demo",
    label: active.label,
    plan: generateDemoPlan(prompt),
  };
}

module.exports = {
  getActiveAiInfo,
  generateWithNito,
};
