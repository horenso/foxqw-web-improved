// Bake just the wood from the WebGL shader for the SVG board, including WebGL-free clients.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const source = readFileSync(new URL("board.c", import.meta.url), "utf8");
const shader = source.split("static const char *fragment =")[1].split('    "     vec2 halfGrid')[0]
  .split("\n").filter(line => line.trim().startsWith('"')).map(line => JSON.parse(line)).join("");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage();
for (const [index, name] of ["kaya", "maple", "walnut"].entries()) {
  const url = await page.evaluate(({ shader, index }) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1440;
    const gl = canvas.getContext("webgl2");
    const program = gl.createProgram();
    function attach(type, code) {
      const stage = gl.createShader(type);
      gl.shaderSource(stage, code);
      gl.compileShader(stage);
      if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(stage));
      gl.attachShader(program, stage);
    }
    attach(gl.VERTEX_SHADER, `#version 300 es
      centroid out vec3 p,n;
      void main(){
        vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
        gl_Position=vec4(v,0.,1.);
        p=vec3(v.x,1.,-v.y)*.5;
        n=vec3(0.,1.,0.);
      }`);
    attach(gl.FRAGMENT_SHADER, shader + "color=vec4(wood,1.);}}}");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.uniform2f(gl.getUniformLocation(program, "size"), 19.05, 19.05);
    gl.uniform3f(gl.getUniformLocation(program, "eye"), 0, 100, 0);
    gl.uniform2f(gl.getUniformLocation(program, "turn"), 1, 0);
    gl.uniform1i(gl.getUniformLocation(program, "timber"), index);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas.toDataURL("image/webp", .94);
  }, { shader, index });
  writeFileSync(new URL(name + ".webp", import.meta.url), Buffer.from(url.split(",")[1], "base64"));
}
await browser.close();
