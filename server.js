import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import { createClient } from "@supabase/supabase-js";

// ===== Configuração do Supabase =====
const SUPABASE_URL = "https://SEU-SUPABASE-URL.supabase.co";
const SUPABASE_KEY = "SUA_SUPABASE_ANON_KEY";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ===== Configuração do Express =====
const app = express();
app.use(cors());
app.use(bodyParser.json());

app.get("/", (req, res) => {
  res.json({
    status: "ok",
    message: "PTC backend is running 🚀"
  });
});

// ===== Rota para registrar usuário =====
app.post("/telegram/register", async (req, res) => {
  const { telegramId, name } = req.body;

  const { data: existingUser } = await supabase
    .from("users")
    .select("*")
    .eq("telegram_id", telegramId)
    .single();

  if (!existingUser) {
    await supabase.from("users").insert({
      telegram_id: telegramId,
      name,
      saldo: 0
    });
  }

  res.json({ success: true });
});

// ===== Rota para retornar saldo =====
app.get("/telegram/saldo/:telegramId", async (req, res) => {
  const { telegramId } = req.params;

  const { data: user } = await supabase
    .from("users")
    .select("saldo")
    .eq("telegram_id", telegramId)
    .single();

  if (!user) return res.json({ success: false });

  res.json({ success: true, saldo: user.saldo });
});

// ===== Rota para pegar anúncio disponível =====
app.get("/telegram/anuncios/:telegramId", async (req, res) => {
  const { telegramId } = req.params;

  // Pega o primeiro anúncio ativo que o usuário ainda não viu
  const { data: ads } = await supabase
    .from("ads")
    .select("*")
    .eq("active", true)
    .order("id", { ascending: true })
    .limit(1);

  if (!ads || ads.length === 0) return res.json({ success: false });

  const ad = ads[0];

  // Verifica se já recebeu recompensa para este anúncio
  const { data: view } = await supabase
    .from("views")
    .select("*")
    .eq("user_id", telegramId)
    .eq("ad_id", ad.id)
    .single();

  if (view) return res.json({ success: false });

  // Retorna anúncio e tempo necessário para receber recompensa
  res.json({
    success: true,
    ad: {
      id: ad.id,
      url: ad.url,
      reward: ad.reward,
      time: ad.time // tempo mínimo em segundos
    }
  });
});

// ===== Rota para confirmar visualização e receber recompensa =====
app.post("/telegram/confirmar", async (req, res) => {
  const { telegramId, adId, timeWatched } = req.body;

  if (!adId || !timeWatched) return res.json({ success: false, msg: "Parâmetros faltando" });

  // Pega o anúncio
  const { data: ad } = await supabase
    .from("ads")
    .select("*")
    .eq("id", adId)
    .single();

  if (!ad) return res.json({ success: false, msg: "Anúncio não encontrado" });

  // Verifica se tempo mínimo foi cumprido
  if (timeWatched < ad.time) {
    return res.json({ success: false, msg: `Assista pelo menos ${ad.time}s para receber a recompensa` });
  }

  // Verifica se já recebeu
  const { data: view } = await supabase
    .from("views")
    .select("*")
    .eq("user_id", telegramId)
    .eq("ad_id", adId)
    .single();

  if (view) return res.json({ success: false, msg: "Recompensa já recebida" });

  // Adiciona recompensa ao saldo
  const { data: user } = await supabase
    .from("users")
    .select("*")
    .eq("telegram_id", telegramId)
    .single();

  if (!user) return res.json({ success: false, msg: "Usuário não encontrado" });

  const newSaldo = user.saldo + ad.reward;

  await supabase
    .from("users")
    .update({ saldo: newSaldo })
    .eq("telegram_id", telegramId);

  // Registra visualização
  await supabase.from("views").insert({
    user_id: telegramId,
    ad_id: adId,
    paid: true,
    timestamp: new Date()
  });

  res.json({ success: true, reward: ad.reward });
});

// ===== Inicia o servidor =====
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Backend PTC rodando na porta ${PORT}`);
});
