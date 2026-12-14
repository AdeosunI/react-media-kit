const extensions: Record<string, string> = {
  "video/webm": "webm",
  "audio/webm": "webm",
  "video/mp4": "mp4",
  "audio/mp4": "m4a",
  "video/ogg": "ogv",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "video/quicktime": "mov",
};

/** Choose a file extension from the recorded container, ignoring codec parameters. */
const handleDownload = (data: Blob) => {
  const mime = data.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const extension = extensions[mime];
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");

  link.href = url;
  link.download = extension ? `recording.${extension}` : "recording";
  link.click();

  // Let the browser begin the download before releasing the object URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default handleDownload;
