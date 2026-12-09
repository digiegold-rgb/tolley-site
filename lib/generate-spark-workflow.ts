/** Native ComfyUI Wan 2.2 I2V, accelerated with the installed LightX2V LoRAs. */
export function sparkVideoWorkflow(input: { image: string; prompt: string; negative_prompt: string; aspect: string; seed: number; prefix: string }) {
  const [width, height] = input.aspect === "16:9" ? [1280, 720] : input.aspect === "1:1" ? [720, 720] : [720, 1280];
  const node = (class_type: string, inputs: Record<string, unknown>) => ({ class_type, inputs });
  const sampler = { steps: 4, cfg: 1, sampler_name: "euler", scheduler: "simple", positive: ["8", 0], negative: ["8", 1], noise_seed: input.seed };
  return {
    "1": node("LoadImage", { image: input.image }),
    "2": node("ImageScale", { image: ["1", 0], width, height, upscale_method: "lanczos", crop: "center" }),
    "3": node("CLIPLoader", { clip_name: "umt5_xxl_fp8_e4m3fn_scaled.safetensors", type: "wan", device: "cpu" }),
    "4": node("CLIPTextEncode", { clip: ["3", 0], text: input.prompt }),
    "5": node("CLIPTextEncode", { clip: ["3", 0], text: input.negative_prompt }),
    "6": node("VAELoader", { vae_name: "wan_2.1_vae.safetensors" }),
    "8": node("WanImageToVideo", { positive: ["4", 0], negative: ["5", 0], vae: ["6", 0], width, height, length: 81, batch_size: 1, start_image: ["2", 0] }),
    "10": node("UNETLoader", { unet_name: "wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors", weight_dtype: "default" }),
    "11": node("UNETLoader", { unet_name: "wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors", weight_dtype: "default" }),
    "12": node("LoraLoaderModelOnly", { model: ["10", 0], lora_name: "wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors", strength_model: 1 }),
    "13": node("LoraLoaderModelOnly", { model: ["11", 0], lora_name: "wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors", strength_model: 1 }),
    "14": node("ModelSamplingSD3", { model: ["12", 0], shift: 5 }),
    "15": node("ModelSamplingSD3", { model: ["13", 0], shift: 5 }),
    "20": node("KSamplerAdvanced", { ...sampler, model: ["14", 0], latent_image: ["8", 2], add_noise: "enable", start_at_step: 0, end_at_step: 2, return_with_leftover_noise: "enable" }),
    "21": node("KSamplerAdvanced", { ...sampler, model: ["15", 0], latent_image: ["20", 0], add_noise: "disable", start_at_step: 2, end_at_step: 4, return_with_leftover_noise: "disable" }),
    "22": node("VAEDecodeTiled", { samples: ["21", 0], vae: ["6", 0], tile_size: 256, overlap: 64, temporal_size: 16, temporal_overlap: 4 }),
    "23": node("VHS_VideoCombine", { images: ["22", 0], frame_rate: 16.2, loop_count: 0, filename_prefix: input.prefix, format: "video/h264-mp4", pix_fmt: "yuv420p", crf: 19, save_metadata: false, pingpong: false, save_output: true }),
  };
}
