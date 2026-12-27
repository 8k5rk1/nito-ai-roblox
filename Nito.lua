--======================================================================
-- Nito — Agente IA com Limite de Créditos para Roblox Studio
-- Fluxo de conexão por código (estilo RoCode):
--   1. Usuário abre o Nito e aceita as permissões do Roblox Studio
--   2. O plugin gera um código de 6 dígitos na tela (ex: 482-915)
--   3. Usuário entra no site do Nito, digita o código e conecta sozinho!
--======================================================================
-- ANTES DE PUBLICAR NA CREATOR STORE (LOJINHA DO ROBLOX):
-- Troque DEFAULT_URL abaixo pelo endereço público do seu site (ex: https://nito-ai.onrender.com)
--======================================================================

local HttpService = game:GetService("HttpService")
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local Selection = game:GetService("Selection")
local ServerScriptService = game:GetService("ServerScriptService")
local StarterPlayer = game:GetService("StarterPlayer")
local StarterGui = game:GetService("StarterGui")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local SETTING_URL = "Nito_ServerUrl_v1"
local SETTING_TOKEN = "Nito_PluginToken_v1"

-- Troque para a URL pública do seu site antes de publicar na Creator Store do Roblox:
local DEFAULT_URL = "http://localhost:3000"

-- Toolbar e botão
local toolbar = plugin:CreateToolbar("Nito")
local toggleButton = toolbar:CreateButton(
	"Abrir Nito",
	"Abre o agente de IA Nito (criação de Parts e Scripts com créditos)",
	"rbxassetid://4458901886"
)
toggleButton.ClickableWhenViewportHidden = true
print("[Nito] Plugin carregado! Clique em 'Abrir Nito' na aba Plugins.")

-- Janela acoplável (DockWidget)
local widgetInfo = DockWidgetPluginGuiInfo.new(
	Enum.InitialDockState.Float,
	false,
	false,
	380,
	560,
	300,
	420
)

local widget = plugin:CreateDockWidgetPluginGui("Nito_MainWidget_v1", widgetInfo)
widget.Title = "Nito — Agente IA"

toggleButton.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)

widget:GetPropertyChangedSignal("Enabled"):Connect(function()
	toggleButton:SetActive(widget.Enabled)
end)

--======================================================================
-- Interface (Tema Escuro Moderno)
--======================================================================
local COLORS = {
	bg = Color3.fromRGB(15, 23, 42),
	card = Color3.fromRGB(30, 41, 59),
	input = Color3.fromRGB(15, 23, 42),
	border = Color3.fromRGB(51, 65, 85),
	text = Color3.fromRGB(241, 245, 249),
	muted = Color3.fromRGB(148, 163, 184),
	primary = Color3.fromRGB(99, 102, 241),
	success = Color3.fromRGB(16, 185, 129),
	danger = Color3.fromRGB(239, 68, 68),
	warning = Color3.fromRGB(245, 158, 11),
}

local function addCorner(parent, radius)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, radius or 8)
	c.Parent = parent
	return c
end

local function addStroke(parent, color, thickness)
	local s = Instance.new("UIStroke")
	s.Color = color or COLORS.border
	s.Thickness = thickness or 1
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Parent = parent
	return s
end

local function addPadding(parent, px)
	local p = Instance.new("UIPadding")
	p.PaddingTop = UDim.new(0, px)
	p.PaddingBottom = UDim.new(0, px)
	p.PaddingLeft = UDim.new(0, px)
	p.PaddingRight = UDim.new(0, px)
	p.Parent = parent
	return p
end

local root = Instance.new("ScrollingFrame")
root.Size = UDim2.fromScale(1, 1)
root.BackgroundColor3 = COLORS.bg
root.BorderSizePixel = 0
root.ScrollBarThickness = 6
root.CanvasSize = UDim2.new(0, 0, 0, 0)
root.AutomaticCanvasSize = Enum.AutomaticSize.Y
root.Parent = widget

addPadding(root, 12)

local rootLayout = Instance.new("UIListLayout")
rootLayout.Padding = UDim.new(0, 10)
rootLayout.SortOrder = Enum.SortOrder.LayoutOrder
rootLayout.Parent = root

local function createCard(order)
	local card = Instance.new("Frame")
	card.LayoutOrder = order
	card.Size = UDim2.new(1, 0, 0, 0)
	card.AutomaticSize = Enum.AutomaticSize.Y
	card.BackgroundColor3 = COLORS.card
	card.BorderSizePixel = 0
	card.Parent = root
	addCorner(card, 10)
	addStroke(card, COLORS.border, 1)
	addPadding(card, 10)

	local layout = Instance.new("UIListLayout")
	layout.Padding = UDim.new(0, 8)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = card
	return card
end

local function createLabel(parent, order, text, size, bold, color)
	local lbl = Instance.new("TextLabel")
	lbl.LayoutOrder = order
	lbl.Size = UDim2.new(1, 0, 0, 0)
	lbl.AutomaticSize = Enum.AutomaticSize.Y
	lbl.BackgroundTransparency = 1
	lbl.Text = text
	lbl.TextColor3 = color or COLORS.text
	lbl.TextSize = size or 13
	lbl.Font = bold and Enum.Font.GothamBold or Enum.Font.Gotham
	lbl.TextXAlignment = Enum.TextXAlignment.Left
	lbl.TextWrapped = true
	lbl.Parent = parent
	return lbl
end

local function createInput(parent, order, placeholder, initialText, height, multiLine)
	local box = Instance.new("TextBox")
	box.LayoutOrder = order
	box.Size = UDim2.new(1, 0, 0, height or 32)
	box.BackgroundColor3 = COLORS.input
	box.BorderSizePixel = 0
	box.PlaceholderText = placeholder
	box.PlaceholderColor3 = COLORS.muted
	box.Text = initialText or ""
	box.TextColor3 = COLORS.text
	box.TextSize = 13
	box.Font = Enum.Font.Gotham
	box.TextXAlignment = Enum.TextXAlignment.Left
	box.TextYAlignment = multiLine and Enum.TextYAlignment.Top or Enum.TextYAlignment.Center
	box.ClearTextOnFocus = false
	box.MultiLine = multiLine == true
	box.TextWrapped = multiLine == true
	box.ClipsDescendants = true
	box.Parent = parent
	addCorner(box, 8)
	addStroke(box, COLORS.border, 1)
	addPadding(box, 8)
	return box
end

local function createButton(parent, order, text, bgColor, height)
	local btn = Instance.new("TextButton")
	btn.LayoutOrder = order
	btn.Size = UDim2.new(1, 0, 0, height or 34)
	btn.BackgroundColor3 = bgColor or COLORS.primary
	btn.BorderSizePixel = 0
	btn.Text = text
	btn.TextColor3 = Color3.fromRGB(255, 255, 255)
	btn.TextSize = 13
	btn.Font = Enum.Font.GothamBold
	btn.AutoButtonColor = true
	btn.Parent = parent
	addCorner(btn, 8)
	return btn
end

--======================================================================
-- Credenciais salvas
--======================================================================
local savedUrl = plugin:GetSetting(SETTING_URL)
if type(savedUrl) ~= "string" or savedUrl == "" then
	savedUrl = DEFAULT_URL
end
local savedToken = plugin:GetSetting(SETTING_TOKEN)
if type(savedToken) ~= "string" then
	savedToken = ""
end

local activeToken = savedToken
local isConnected = false
local isBusy = false
local currentCost = 5
local pollSessionId = 0

--======================================================================
-- 1. Card de Status / Saldo
--======================================================================
local statusCard = createCard(1)
createLabel(statusCard, 1, "⚡ Nito — Agente IA", 15, true, COLORS.text)
local accountStatusLabel = createLabel(
	statusCard,
	2,
	"Desconectado. Clique em 'Gerar Código de Conexão' abaixo.",
	12,
	false,
	COLORS.warning
)
local creditsInfoLabel = createLabel(
	statusCard,
	3,
	"Créditos: --  |  Uso hoje: --/--",
	13,
	true,
	COLORS.success
)

local accountActionsRow = Instance.new("Frame")
accountActionsRow.LayoutOrder = 4
accountActionsRow.Size = UDim2.new(1, 0, 0, 28)
accountActionsRow.BackgroundTransparency = 1
accountActionsRow.Visible = false
accountActionsRow.Parent = statusCard

local accLayout = Instance.new("UIListLayout")
accLayout.FillDirection = Enum.FillDirection.Horizontal
accLayout.Padding = UDim.new(0, 6)
accLayout.Parent = accountActionsRow

local refreshSaldoBtn = Instance.new("TextButton")
refreshSaldoBtn.Size = UDim2.new(0.5, -3, 1, 0)
refreshSaldoBtn.BackgroundColor3 = Color3.fromRGB(51, 65, 85)
refreshSaldoBtn.BorderSizePixel = 0
refreshSaldoBtn.Text = "🔄 Atualizar Saldo"
refreshSaldoBtn.TextColor3 = COLORS.text
refreshSaldoBtn.TextSize = 11
refreshSaldoBtn.Font = Enum.Font.GothamBold
refreshSaldoBtn.Parent = accountActionsRow
addCorner(refreshSaldoBtn, 6)

local disconnectBtn = Instance.new("TextButton")
disconnectBtn.Size = UDim2.new(0.5, -3, 1, 0)
disconnectBtn.BackgroundColor3 = Color3.fromRGB(127, 29, 29)
disconnectBtn.BorderSizePixel = 0
disconnectBtn.Text = "Sair / Trocar Conta"
disconnectBtn.TextColor3 = Color3.fromRGB(254, 202, 202)
disconnectBtn.TextSize = 11
disconnectBtn.Font = Enum.Font.GothamBold
disconnectBtn.Parent = accountActionsRow
addCorner(disconnectBtn, 6)

--======================================================================
-- 2. Card de Conexão estilo RoCode (Permissões -> Código de 6 dígitos)
--======================================================================
local pairingCard = createCard(2)
createLabel(pairingCard, 1, "🔗 Conectar sua conta Nito", 14, true)
createLabel(
	pairingCard,
	2,
	"1. Clique abaixo para gerar seu código (se o Roblox Studio pedir permissão HTTP/Scripts, clique em Allow / Permitir).\n2. Entre no site do Nito, faça login e digite o código gerado!",
	12,
	false,
	COLORS.muted
)

local startPairingBtn = createButton(pairingCard, 3, "🔗 Gerar Código de Conexão", COLORS.success, 38)

-- Caixa grande onde o código de 6 dígitos aparece
local codeBoxFrame = Instance.new("Frame")
codeBoxFrame.LayoutOrder = 4
codeBoxFrame.Size = UDim2.new(1, 0, 0, 0)
codeBoxFrame.AutomaticSize = Enum.AutomaticSize.Y
codeBoxFrame.BackgroundColor3 = Color3.fromRGB(15, 23, 42)
codeBoxFrame.BorderSizePixel = 0
codeBoxFrame.Visible = false
codeBoxFrame.Parent = pairingCard
addCorner(codeBoxFrame, 10)
addStroke(codeBoxFrame, COLORS.primary, 2)
addPadding(codeBoxFrame, 12)

local codeBoxLayout = Instance.new("UIListLayout")
codeBoxLayout.Padding = UDim.new(0, 6)
codeBoxLayout.SortOrder = Enum.SortOrder.LayoutOrder
codeBoxLayout.Parent = codeBoxFrame

createLabel(codeBoxFrame, 1, "SEU CÓDIGO DE VINCULAÇÃO:", 11, true, COLORS.muted)

local pairingCodeLabel = Instance.new("TextLabel")
pairingCodeLabel.LayoutOrder = 2
pairingCodeLabel.Size = UDim2.new(1, 0, 0, 42)
pairingCodeLabel.BackgroundTransparency = 1
pairingCodeLabel.Text = "000-000"
pairingCodeLabel.TextColor3 = Color3.fromRGB(110, 231, 183)
pairingCodeLabel.TextSize = 30
pairingCodeLabel.Font = Enum.Font.Code
pairingCodeLabel.TextXAlignment = Enum.TextXAlignment.Center
pairingCodeLabel.Parent = codeBoxFrame

local pairingHintLabel = createLabel(
	codeBoxFrame,
	3,
	"Digite esse código no site do Nito. Aguardando confirmação automática...",
	11,
	false,
	Color3.fromRGB(199, 210, 254)
)
pairingHintLabel.TextXAlignment = Enum.TextXAlignment.Center

--======================================================================
-- 3. Card do Agente Nito (Prompt + Sugestões + Gerar)
--======================================================================
local aiCard = createCard(3)
aiCard.Visible = false
createLabel(aiCard, 1, "✨ Pedir ao Nito", 14, true)
createLabel(
	aiCard,
	2,
	"Descreva o objeto, construção ou script Luau que você quer criar:",
	12,
	false,
	COLORS.muted
)

local quickRow = Instance.new("Frame")
quickRow.LayoutOrder = 3
quickRow.Size = UDim2.new(1, 0, 0, 28)
quickRow.BackgroundTransparency = 1
quickRow.Parent = aiCard

local quickLayout = Instance.new("UIListLayout")
quickLayout.FillDirection = Enum.FillDirection.Horizontal
quickLayout.Padding = UDim.new(0, 6)
quickLayout.Parent = quickRow

local promptInput = createInput(
	aiCard,
	4,
	"Ex: Nito, crie uma casa simples com iluminação e um script de moedas...",
	"",
	92,
	true
)

local QUICK_PROMPTS = {
	{ label = "🏠 Casa", text = "Crie uma casa simples com piso, paredes, telhado e lâmpada" },
	{ label = "🏃 Obby", text = "Crie um mini obby colorido com 5 plataformas" },
	{ label = "🪙 Moedas", text = "Crie um sistema de moedas coletáveis com leaderstats" },
	{ label = "🔥 Lava", text = "Crie um bloco de lava que dá dano ao encostar" },
}

for _, preset in ipairs(QUICK_PROMPTS) do
	local chip = Instance.new("TextButton")
	chip.Size = UDim2.new(0.25, -5, 1, 0)
	chip.BackgroundColor3 = Color3.fromRGB(49, 46, 129)
	chip.BorderSizePixel = 0
	chip.Text = preset.label
	chip.TextColor3 = Color3.fromRGB(224, 231, 255)
	chip.TextSize = 11
	chip.Font = Enum.Font.GothamBold
	chip.Parent = quickRow
	addCorner(chip, 6)

	chip.MouseButton1Click:Connect(function()
		promptInput.Text = preset.text
	end)
end

local generateBtn = createButton(aiCard, 5, "⚡ Criar com Nito (-5 créditos)", COLORS.primary, 38)

--======================================================================
-- 4. Card de Resultado / Log
--======================================================================
local logCard = createCard(4)
createLabel(logCard, 1, "📋 Resposta do Nito", 13, true)
local outputLabel = createLabel(
	logCard,
	2,
	"Conecte sua conta usando o código de 6 dígitos para começar a criar Parts e Scripts automaticamente (com Ctrl+Z).",
	12,
	false,
	COLORS.muted
)

--======================================================================
-- 5. Card de Configurações Avançadas (URL do servidor)
--======================================================================
local settingsCard = createCard(5)
local toggleSettingsBtn = createButton(settingsCard, 1, "⚙️ Configurar Servidor (URL)", Color3.fromRGB(51, 65, 85), 28)

local settingsBody = Instance.new("Frame")
settingsBody.LayoutOrder = 2
settingsBody.Size = UDim2.new(1, 0, 0, 0)
settingsBody.AutomaticSize = Enum.AutomaticSize.Y
settingsBody.BackgroundTransparency = 1
settingsBody.Visible = false
settingsBody.Parent = settingsCard

local sbLayout = Instance.new("UIListLayout")
sbLayout.Padding = UDim.new(0, 6)
sbLayout.SortOrder = Enum.SortOrder.LayoutOrder
sbLayout.Parent = settingsBody

createLabel(settingsBody, 1, "URL do Servidor Nito:", 11, false, COLORS.muted)
local urlInput = createInput(settingsBody, 2, DEFAULT_URL, savedUrl, 30, false)
local saveUrlBtn = createButton(settingsBody, 3, "Salvar URL", COLORS.primary, 28)

toggleSettingsBtn.MouseButton1Click:Connect(function()
	settingsBody.Visible = not settingsBody.Visible
end)

--======================================================================
-- Helpers de Rede e Estado
--======================================================================
local function getBaseUrl()
	local raw = string.gsub(urlInput.Text or "", "^%s*(.-)%s*$", "%1")
	raw = string.gsub(raw, "/+$", "")
	if raw == "" then
		raw = DEFAULT_URL
	end
	return raw
end

local function setOutput(message, color)
	outputLabel.Text = message
	outputLabel.TextColor3 = color or COLORS.text
end

local function setConnectedUI(connected, data)
	isConnected = connected
	pairingCard.Visible = not connected
	aiCard.Visible = connected
	accountActionsRow.Visible = connected

	if connected and data then
		currentCost = tonumber(data.costPerPrompt) or 5
		generateBtn.Text = string.format("⚡ Criar com Nito (-%d créditos)", currentCost)
		local modeTag = tostring(data.aiLabel or data.aiMode or "Demo")
		accountStatusLabel.Text = string.format("Conectado como @%s • %s", tostring(data.username), modeTag)
		accountStatusLabel.TextColor3 = COLORS.success
		creditsInfoLabel.Text = string.format(
			"Créditos: %d  |  Uso hoje: %d/%d",
			tonumber(data.credits) or 0,
			tonumber(data.usedToday) or 0,
			tonumber(data.maxDailyRequests) or 20
		)
	else
		accountStatusLabel.Text = "Desconectado. Gere o código abaixo e digite no site do Nito."
		accountStatusLabel.TextColor3 = COLORS.warning
		creditsInfoLabel.Text = "Créditos: --  |  Uso hoje: --/--"
	end
end

local function httpJson(method, path, bodyTable, useToken)
	local baseUrl = getBaseUrl()
	local headers = {
		["Content-Type"] = "application/json",
	}
	if useToken then
		if activeToken == "" then
			return false, 0, { error = "Sua conta não está conectada." }
		end
		headers["X-Plugin-Token"] = activeToken
	end

	local reqOptions = {
		Url = baseUrl .. path,
		Method = method,
		Headers = headers,
	}
	if bodyTable ~= nil then
		reqOptions.Body = HttpService:JSONEncode(bodyTable)
	end

	local ok, response = pcall(function()
		return HttpService:RequestAsync(reqOptions)
	end)

	if not ok then
		return false, 0, {
			error = "Permissão HTTP necessária ou servidor offline (" .. baseUrl .. "). Aceite a permissão do Roblox Studio e tente novamente. Detalhe: " .. tostring(response),
		}
	end

	local decoded = nil
	if response.Body and response.Body ~= "" then
		local decOk, parsed = pcall(function()
			return HttpService:JSONDecode(response.Body)
		end)
		if decOk and type(parsed) == "table" then
			decoded = parsed
		end
	end

	if not response.Success then
		local errMsg = (decoded and decoded.error) or ("Erro HTTP " .. tostring(response.StatusCode))
		return false, response.StatusCode, { error = errMsg, raw = decoded }
	end

	return true, response.StatusCode, decoded or {}
end

local function refreshAccount()
	if activeToken == "" then
		setConnectedUI(false)
		return false
	end

	accountStatusLabel.Text = "Verificando conta Nito..."
	accountStatusLabel.TextColor3 = COLORS.muted

	local ok, statusCode, data = httpJson("GET", "/api/plugin/me", nil, true)
	if not ok then
		if statusCode == 401 then
			activeToken = ""
			plugin:SetSetting(SETTING_TOKEN, "")
			setConnectedUI(false)
		else
			accountStatusLabel.Text = "Erro: " .. tostring(data.error)
			accountStatusLabel.TextColor3 = COLORS.danger
		end
		return false
	end

	setConnectedUI(true, data)
	return true
end

--======================================================================
-- Fluxo de Pareamento estilo RoCode (Gera código -> Poll automático)
--======================================================================
local function startDevicePairing()
	if isBusy then return end
	isBusy = true
	pollSessionId += 1
	local mySession = pollSessionId

	plugin:SetSetting(SETTING_URL, getBaseUrl())
	startPairingBtn.Text = "⏳ Pedindo permissões e gerando código..."
	setOutput("Aguardando permissão HTTP do Roblox Studio e gerando código...", COLORS.muted)

	local ok, _, data = httpJson("POST", "/api/plugin/device/start", {}, false)
	isBusy = false

	if not ok or not data.code or not data.deviceSecret then
		startPairingBtn.Text = "🔗 Gerar Código de Conexão"
		setOutput("Erro ao gerar código: " .. tostring(data.error), COLORS.danger)
		return
	end

	local code = tostring(data.code)
	local secret = tostring(data.deviceSecret)

	codeBoxFrame.Visible = true
	pairingCodeLabel.Text = code
	pairingHintLabel.Text = "Acesse " .. getBaseUrl() .. ", faça login e digite o código acima.\nConectando automaticamente..."
	startPairingBtn.Text = "🔄 Gerar Outro Código"
	setOutput("Código gerado: " .. code .. " — digite no site do Nito para conectar!", COLORS.success)

	-- Polling automático a cada 2.5 segundos
	task.spawn(function()
		local maxChecks = 240 -- ~10 minutos
		for _ = 1, maxChecks do
			task.wait(2.5)
			if pollSessionId ~= mySession or isConnected then
				return
			end

			local pOk, _, pData = httpJson("POST", "/api/plugin/device/poll", {
				code = code,
				deviceSecret = secret,
			}, false)

			if pOk and pData then
				if pData.status == "approved" and type(pData.pluginToken) == "string" then
					activeToken = pData.pluginToken
					plugin:SetSetting(SETTING_TOKEN, activeToken)
					codeBoxFrame.Visible = false
					setConnectedUI(true, pData)
					setOutput("🎉 Conta @" .. tostring(pData.username) .. " conectada com sucesso! Agora você já pode pedir criações ao Nito.", COLORS.success)
					return
				elseif pData.status == "expired" then
					pairingHintLabel.Text = "Código expirado. Clique em 'Gerar Outro Código'."
					setOutput("O código expirou. Clique em 'Gerar Outro Código' para tentar novamente.", COLORS.warning)
					return
				end
			end
		end
	end)
end

--======================================================================
-- Motor de Construção no Roblox Studio (Parts, Luzes e Scripts Luau)
--======================================================================
local function getSpawnOrigin()
	local cam = workspace.CurrentCamera
	local basePos = Vector3.new(0, 0, 0)
	if cam then
		local ahead = cam.CFrame.Position + cam.CFrame.LookVector * 22
		basePos = Vector3.new(math.floor(ahead.X + 0.5), 0, math.floor(ahead.Z + 0.5))
	end

	local rayOrigin = Vector3.new(basePos.X, 150, basePos.Z)
	local rayResult = workspace:Raycast(rayOrigin, Vector3.new(0, -300, 0))
	if rayResult then
		basePos = Vector3.new(basePos.X, rayResult.Position.Y, basePos.Z)
	end
	return basePos
end

local function resolveScriptParent(parentName, model)
	if parentName == "Model" and model then
		return model
	elseif parentName == "Workspace" then
		return workspace
	elseif parentName == "ServerScriptService" then
		return ServerScriptService
	elseif parentName == "StarterPlayerScripts" then
		return StarterPlayer:FindFirstChild("StarterPlayerScripts") or StarterPlayer
	elseif parentName == "StarterGui" then
		return StarterGui
	elseif parentName == "ReplicatedStorage" then
		return ReplicatedStorage
	end
	return ServerScriptService
end

local function buildPlanInStudio(plan)
	local actions = plan.actions
	if type(actions) ~= "table" or #actions == 0 then
		return 0, 0
	end

	local recording = nil
	pcall(function()
		recording = ChangeHistoryService:TryBeginRecording("Nito", "Criação Nito")
	end)

	local origin = getSpawnOrigin()
	local hasSpatialParts = false
	for _, act in ipairs(actions) do
		if act.type == "part" then
			hasSpatialParts = true
			break
		end
	end

	local model = nil
	if hasSpatialParts then
		model = Instance.new("Model")
		model.Name = (type(plan.modelName) == "string" and plan.modelName ~= "") and plan.modelName or "Nito_Model"
		model.Parent = workspace
	end

	local createdPartsByName = {}
	local createdRoots = {}
	if model then
		table.insert(createdRoots, model)
	end

	local partsCount = 0
	local scriptsCount = 0

	for _, act in ipairs(actions) do
		local actType = string.lower(tostring(act.type or ""))

		if actType == "part" then
			local shape = tostring(act.shape or "Block")
			local part
			if shape == "Wedge" then
				part = Instance.new("WedgePart")
			else
				part = Instance.new("Part")
				pcall(function()
					part.Shape = Enum.PartType[shape]
				end)
			end

			part.Name = tostring(act.name or "Part")
			local sz = act.size or { 4, 1, 4 }
			part.Size = Vector3.new(tonumber(sz[1]) or 4, tonumber(sz[2]) or 1, tonumber(sz[3]) or 4)

			local pos = act.position or { 0, 0.5, 0 }
			local rot = act.rotation or { 0, 0, 0 }
			local worldPos = origin + Vector3.new(tonumber(pos[1]) or 0, tonumber(pos[2]) or 0.5, tonumber(pos[3]) or 0)
			part.CFrame = CFrame.new(worldPos)
				* CFrame.Angles(
					math.rad(tonumber(rot[1]) or 0),
					math.rad(tonumber(rot[2]) or 0),
					math.rad(tonumber(rot[3]) or 0)
				)

			local col = act.color or { 163, 162, 165 }
			part.Color = Color3.fromRGB(tonumber(col[1]) or 163, tonumber(col[2]) or 162, tonumber(col[3]) or 165)

			if type(act.material) == "string" then
				pcall(function()
					part.Material = Enum.Material[act.material]
				end)
			end

			part.Transparency = tonumber(act.transparency) or 0
			part.Anchored = act.anchored ~= false
			part.CanCollide = act.canCollide ~= false
			part.TopSurface = Enum.SurfaceType.Smooth
			part.BottomSurface = Enum.SurfaceType.Smooth
			part.Parent = model or workspace

			createdPartsByName[part.Name] = part
			partsCount += 1

		elseif actType == "pointlight" then
			local targetPart = createdPartsByName[tostring(act.parentName or "")]
			if targetPart then
				local light = Instance.new("PointLight")
				local col = act.color or { 255, 235, 190 }
				light.Color = Color3.fromRGB(tonumber(col[1]) or 255, tonumber(col[2]) or 235, tonumber(col[3]) or 190)
				light.Brightness = tonumber(act.brightness) or 2
				light.Range = tonumber(act.range) or 16
				light.Parent = targetPart
			end

		elseif actType == "script" or actType == "localscript" or actType == "modulescript" then
			local className = "Script"
			if actType == "localscript" then
				className = "LocalScript"
			elseif actType == "modulescript" then
				className = "ModuleScript"
			end

			local scr = Instance.new(className)
			scr.Name = tostring(act.name or "Nito_Script")
			scr.Source = tostring(act.source or "-- Gerado pelo Nito AI")
			local targetParent = resolveScriptParent(tostring(act.parent or "ServerScriptService"), model)
			scr.Parent = targetParent
			if targetParent ~= model then
				table.insert(createdRoots, scr)
			end
			scriptsCount += 1
		end
	end

	if recording then
		pcall(function()
			ChangeHistoryService:FinishRecording(recording, Enum.FinishRecordingOperation.Commit)
		end)
	else
		pcall(function()
			ChangeHistoryService:SetWaypoint("Nito Generation")
		end)
	end

	if #createdRoots > 0 then
		pcall(function()
			Selection:Set(createdRoots)
		end)
	end

	return partsCount, scriptsCount
end

--======================================================================
-- Eventos dos Botões
--======================================================================
startPairingBtn.MouseButton1Click:Connect(startDevicePairing)

saveUrlBtn.MouseButton1Click:Connect(function()
	plugin:SetSetting(SETTING_URL, getBaseUrl())
	setOutput("URL do servidor salva: " .. getBaseUrl(), COLORS.success)
	if activeToken ~= "" then
		refreshAccount()
	end
end)

refreshSaldoBtn.MouseButton1Click:Connect(function()
	if isBusy then return end
	isBusy = true
	refreshAccount()
	isBusy = false
end)

disconnectBtn.MouseButton1Click:Connect(function()
	pollSessionId += 1
	activeToken = ""
	plugin:SetSetting(SETTING_TOKEN, "")
	codeBoxFrame.Visible = false
	startPairingBtn.Text = "🔗 Gerar Código de Conexão"
	setConnectedUI(false)
	setOutput("Conta desconectada. Gere um novo código quando quiser entrar novamente.", COLORS.muted)
end)

generateBtn.MouseButton1Click:Connect(function()
	if isBusy then return end

	local prompt = string.gsub(promptInput.Text or "", "^%s*(.-)%s*$", "%1")
	if #prompt < 3 then
		setOutput("Digite o que você deseja criar (pelo menos 3 caracteres).", COLORS.warning)
		return
	end

	isBusy = true
	local oldText = generateBtn.Text
	generateBtn.Text = "⏳ Nito pensando..."
	generateBtn.BackgroundColor3 = Color3.fromRGB(71, 85, 105)
	setOutput("Enviando pedido para o Agente Nito...", COLORS.muted)

	local ok, statusCode, data = httpJson("POST", "/api/plugin/generate", {
		prompt = prompt,
	}, true)

	if not ok then
		local color = (statusCode == 402 or statusCode == 429) and COLORS.warning or COLORS.danger
		setOutput("Aviso: " .. tostring(data.error), color)
		generateBtn.Text = oldText
		generateBtn.BackgroundColor3 = COLORS.primary
		isBusy = false
		return
	end

	creditsInfoLabel.Text = string.format(
		"Créditos: %d  |  Uso hoje: %d/%d",
		tonumber(data.creditsRemaining) or 0,
		tonumber(data.usedToday) or 0,
		tonumber(data.maxDailyRequests) or 20
	)

	local plan = data.plan or {}
	local partsCount, scriptsCount = buildPlanInStudio(plan)

	local summary = string.format(
		"%s\n\n✅ Criado no Studio: %d Part(s) e %d Script(s).\n💰 Restam %d créditos. (Use Ctrl+Z se quiser desfazer)",
		tostring(plan.reply or "Concluído!"),
		partsCount,
		scriptsCount,
		tonumber(data.creditsRemaining) or 0
	)
	setOutput(summary, COLORS.success)

	generateBtn.Text = oldText
	generateBtn.BackgroundColor3 = COLORS.primary
	isBusy = false
end)

-- Se já tiver token salvo, conecta automaticamente
if activeToken ~= "" then
	task.defer(function()
		refreshAccount()
	end)
end
