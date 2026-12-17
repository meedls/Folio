class Recorder extends AudioWorkletProcessor {
  process(inputs) {
    const pcm = inputs[0]?.[0]
    if (pcm) {
      this.port.postMessage(Int16Array.from(pcm, x => Math.max(-1, Math.min(1, x)) * 32767))
    }
    return true
  }
}
registerProcessor("recorder", Recorder)
