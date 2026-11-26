import { Config } from "@remotion/cli/config";

// Default render settings for every reel (from the guide: h264, ~16 Mbps, 320k audio)
Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(95);
Config.setCodec("h264");
Config.setVideoBitrate("16M");
Config.setAudioBitrate("320k");
Config.setOverwriteOutput(true);
