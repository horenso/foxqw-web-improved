// The viewer owns rules and input. This module only paints snapshots.
#include <emscripten.h>
#include <emscripten/html5.h>
#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"

static signed char cells[3*19*19];
static signed char *const offsets = cells + 19*19;
static Model body, stone;
static Shader surface;
static int shadowLoc, aspectLoc;
static int timberLoc, kindLoc, sizeLoc, gridLoc, lightLoc, markerLoc, occupiedLoc;

// Rasterize the two rows of labels once. Sampling them on the wood lets the
// depth buffer hide the ink wherever a stone is closer to the camera.
EM_JS(void, rasterizeLabels, (unsigned char *pixels, int tile), {
    if (!Module["coordinates"]) return;
    const canvas = document.createElement("canvas");
    canvas.width = 32*tile;
    canvas.height = 2*tile;
    const ctx = canvas.getContext("2d");
    ctx.font = "600 " + Math.round(.48*tile) + "px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i=0; i<19; i++) {
        ctx.fillText("ABCDEFGHJKLMNOPQRST"[i], (i+.5)*tile, tile*.5);
        ctx.fillText(String(i+1), (i+.5)*tile, tile*1.5);
    }
    HEAPU8.set(ctx.getImageData(0,0,canvas.width,canvas.height).data, pixels);
});

static Texture2D coordinateTexture(void) {
    const int tile = 64;
    Image image = GenImageColor(32*tile,2*tile,BLANK);
    rasterizeLabels(image.data,tile);
    Texture2D texture = LoadTextureFromImage(image);
    UnloadImage(image);
    GenTextureMipmaps(&texture);
    SetTextureFilter(texture,TEXTURE_FILTER_TRILINEAR);
    return texture;
}

static const char *vertex =
    "#version 300 es\n"
    "in vec3 vertexPosition, vertexNormal; in vec2 vertexTexCoord; out vec2 uv;"
    "uniform mat4 mvp;"
    "out vec3 p, n;"
    "void main(){uv=vertexTexCoord; p=vertexPosition; n=vertexNormal; gl_Position=mvp*vec4(p,1.);}";

// Model-space shading keeps the grain attached to the block and the ink
// antialiased independently of board size.
static const char *fragment =
    "#version 300 es\n"
    "precision highp float; precision highp int; in vec2 uv; in vec3 p,n; out vec4 color;"
    "uniform sampler2D texture0;"
    "uniform float shadow, aspect; uniform vec3 marker; uniform ivec4 occupied[91];"
    "uniform vec2 gridExtent; uniform vec2 size; uniform vec2 turn; uniform int kind; uniform int timber;"
    "float hash(float t){return fract(sin(mod(t,4096.)*73.31)*4312.21);}"
    "float noise(float t){return mix(hash(floor(t)),hash(floor(t)+1.),smoothstep(0.,1.,fract(t)));}"
    "void main(){"
    " mat2 rot=mat2(turn.x,turn.y,-turn.y,turn.x);"
    " if(kind==0){"
    "   vec2 q=p.xz*size;"
    "   float u=q.x+.07*sin(q.y*.48+q.x*.7)+.03*sin(q.y*.91+q.x)+.009*noise(q.y);"
    "   if(n.y<.5) u=p.y*size.x*.1+.04*sin(q.x*.74)+.05*noise(q.x*.47);"
    "   float grain=.10*noise(u*7.)+.084*noise(36.*u)+.025*sin(51.*u)+.082*noise(1.7*u);"
    "   vec3 wood=vec3(.949,.652,.218)-vec3(.84,.89,.53)*grain;"
    // Maple has fine, low-contrast lines. Walnut has a broader, wavy figure.
    "   if(timber==1){"
    "     float fine=.055*noise(22.*u)+.035*noise(6.*u)+.025*noise(1.6*u);"
    "     wood=vec3(.985,.842,.64)-vec3(.61,.85,1.)*fine;"
    "   }else if(timber==2){"
    "     float v=u+.22*sin(.55*u+.38*q.y)+.08*noise(.57*u);"
    "     float bands=.095*noise(2.7*v)+.075*noise(13.*v)+.03*sin(31.*v)+.055*noise(v);"
    "     wood=vec3(.79,.52,.34)-vec3(.86,.76,.62)*bands;"
    "   }"
    "   if(timber==3) wood=vec3(214.,183.,125.)/255.;"
    "   if(n.y<.5) wood*=vec3(.56,.47,.42)*(.91+.14*p.y);"
    "   else {"
    "     if(timber!=3){"
    "       vec2 t=rot*p.xz;"
    "       wood+=vec3(.08,.14,.23)*smoothstep(.15,.55,-t.x+.28*t.y);"
    "       wood+=.095*smoothstep(.494,.5,max(abs(p.x),abs(p.z)));"
    "     }"
    "     vec2 halfGrid=gridExtent;"
    "     vec2 d=abs(fract(q+halfGrid+.5)-.5);"
    "     float line=max(min(d.x,d.y),max(abs(q.x)-halfGrid.x,abs(q.y)-halfGrid.y));"
    "     float aa=max(.023,max(fwidth(q.x),fwidth(q.y))*.75);"
    "     float ink=1.-smoothstep(.025-aa,.025+aa,line);"
    "     float mid=halfGrid.x;"
    "     vec2 a=abs(q);"
    "     if(size.x==size.y && (mid>8.9 || abs(mid-6.)<.01 || abs(mid-4.)<.01)){"
    "       vec2 corner=abs(a-(mid-(mid<5.?2.:3.)));"
    "       float star=mid>8.9?length(min(a,corner)):min(length(a),length(corner));"
    "       ink=max(ink,1.-smoothstep(.091-aa,.091+aa,star));"
    "     }"
    "     wood=mix(wood,vec3(.19,.12,.064),ink);"
    // Express the fragment relative to the nearest label, keeping text upright.
    "     vec2 cell=q+halfGrid;"
    "     vec2 axis=round(cell);"
    "     bool column=abs(q.y)>halfGrid.y+.31 && axis.x>=0. && axis.x<=2.*halfGrid.x;"
    "     bool row=abs(q.x)>halfGrid.x+.31 && axis.y>=0. && axis.y<=2.*halfGrid.y;"
    "     vec2 edgeLabel=halfGrid+sign(q)*(halfGrid+.925);"
    "     vec2 anchor=column?vec2(axis.x,edgeLabel.y):vec2(edgeLabel.x,axis.y);"
    "     vec2 glyph=rot*(cell-anchor)/.82+.5;"
    "     vec2 tile=column?vec2(axis.x,0.):vec2(2.*halfGrid.y-axis.y,1.);"
    "     if((column || row) && all(lessThan(abs(glyph-.5),vec2(.48)))){"
    "       float alpha=textureLod(texture0,(tile+glyph)/vec2(32.,2.),clamp(log2(aa*80.),0.,3.)).a;"
    "       wood=mix(wood,vec3(.19,.12,.064),alpha);"
    "     }"
    // Each soft shadow has radius .78 grid units, so only the four corners
    // of the light-offset cell can contribute. Blend on the wood itself to
    // avoid depth conflicts between the board and translucent shadow planes.
    "     vec2 offsetCell=cell-transpose(rot)*vec2(.14,.055);"
    "     ivec2 baseCell=ivec2(floor(offsetCell));"
    "     float light=1.;"
    "     for(int j=0;j<2;j++) for(int i=0;i<2;i++){"
    "       ivec2 pos=baseCell+ivec2(i,j);"
    "       if(any(lessThan(pos,ivec2(0))) || any(greaterThanEqual(pos,ivec2(19)))) continue;"
    "       int index=pos.y*19+pos.x;"
    "       int code=occupied[index/4][index%4];"
    "       if(code==0) continue;"
    "       vec2 shift=(vec2(code&31,code>>5)-16.)*.01;"
    "       float r=length(offsetCell-vec2(pos)-shift)/1.56;"
    "       light*=1.-shadow*(1.-smoothstep(.145,.50,r));"
    "     }"
    "     wood=mix(vec3(.068,.038,.018),wood,light);"
    "   }"
    "   color=vec4(wood,1.);"
    " } else {"
    "   vec3 normal=normalize(n*vec3(1.,aspect,1.));"
    "   normal.xz=rot*normal.xz;"
    "   float diffuse=max(0.,dot(normal,normalize(vec3(-.92,.76,-.22))));"
    "   float highlight=max(0.,dot(normal,normalize(vec3(-.66,1.,.04))));"
    "   float rim=smoothstep(-.2,.88,normal.y);"
    "   vec3 black=vec3(.022,.026,.032)+vec3(.065,.092,.121)*diffuse+.024*rim;"
    "   vec3 white=vec3(.63,.62,.58)+vec3(.18,.22,.26)*rim+.16*diffuse;"
    "   vec3 spec=vec3(.76,.89,1.)*(.105*pow(highlight,12.)+.07*pow(highlight,44.));"
    "   vec3 base=kind>0?black:white;"
    // Inlay on the upper hemisphere. Use model coordinates so the ring
    // follows the curved mesh and participates in normal depth testing.
    "   if(abs(kind)==3 && p.y>0.){"
    "     float radius=length(p.xz);"
    "     float aa=max(.008,.65*fwidth(radius));"
    "     float edge=abs(radius-.39);"
    "     vec3 contrast=kind>0?vec3(.98,.95,.86):vec3(.055,.078,.09);"
    "     float band=1.-smoothstep(.082-aa,.082+aa,edge);"
    "     vec3 ink=contrast;"
    "     if(marker.r>=0.){"
    "       ink=mix(contrast,marker,1.-smoothstep(.075-aa,.075+aa,edge));"
    "       band=1.-smoothstep(.115-aa,.115+aa,edge);"
    "     }"
    "     base=mix(base,ink*(.9+.12*diffuse),band);"
    "     spec*=1.-.75*band;"
    "   }"
    "   color=vec4(base+spec,1.);"
    " }"
    "}";

static Model model(Mesh mesh) {
    Model result = LoadModelFromMesh(mesh);
    result.materials[0].shader = surface;
    return result;
}

EMSCRIPTEN_KEEPALIVE signed char *initialize(void) {
    // Use rlgl directly so GLFW doesn't install document-wide input handlers.
    EmscriptenWebGLContextAttributes attrs;
    emscripten_webgl_init_context_attributes(&attrs);
    attrs.majorVersion = 2;
    attrs.alpha = true;
    attrs.antialias = true;
    attrs.preserveDrawingBuffer = true;
    EMSCRIPTEN_WEBGL_CONTEXT_HANDLE ctx = emscripten_webgl_create_context("#goban", &attrs);
    if (ctx <= 0 || emscripten_webgl_make_context_current(ctx) != EMSCRIPTEN_RESULT_SUCCESS) return NULL;
    SetTraceLogLevel(LOG_WARNING);
    rlglInit(1,1);
    rlEnableDepthTest();
    surface = LoadShaderFromMemory(vertex,fragment);
    if (!surface.id || surface.id == rlGetShaderIdDefault()) return NULL;
    markerLoc = GetShaderLocation(surface,"marker");
    shadowLoc = GetShaderLocation(surface,"shadow");
    aspectLoc = GetShaderLocation(surface,"aspect");
    timberLoc = GetShaderLocation(surface,"timber");
    kindLoc = GetShaderLocation(surface,"kind");
    lightLoc = GetShaderLocation(surface,"turn");
    sizeLoc = GetShaderLocation(surface,"size");
    gridLoc = GetShaderLocation(surface,"gridExtent");
    body = model(GenMeshCube(1,1,1));
    body.materials[0].maps[MATERIAL_MAP_DIFFUSE].texture = coordinateTexture();
    stone = model(GenMeshSphere(1,16,24));
    occupiedLoc = GetShaderLocation(surface,"occupied[0]");
    return cells;
}

static void draw(Model m, Vector3 pos, Vector3 scale, int kind) {
    SetShaderValue(surface,kindLoc,&kind,SHADER_UNIFORM_INT);
    DrawModelEx(m,pos,(Vector3){0,1,0},0,scale,WHITE);
}

EMSCRIPTEN_KEEPALIVE void render(int w, int h, int pixelsX, int pixelsY, float margin, float tilt,
                                float angle, float distance, float depth, float span,
                                float height, float origin, int last, int tone, int timber,
                                float shadow, float thickness) {
    if (w<2 || h<2 || w>19 || h>19) return;
    float width=w-1+2*margin, length=h-1+2*margin;
    Vector3 eye={0,distance*cosf(tilt),distance*sinf(tilt)};
    Matrix view=MatrixLookAt(eye,(Vector3){0},(Vector3){0,0,-1});
    rlViewport(0,0,pixelsX,pixelsY);
    rlSetMatrixProjection(MatrixFrustum(-span/(2*distance),span/(2*distance),
                          (origin-height)/distance,origin/distance,1,120));
    rlSetMatrixModelview(MatrixMultiply(MatrixRotateY(-angle),view));
    rlClearColor(0,0,0,0);
    rlClearScreenBuffers();
    float radius=thickness/2, aspect=.485f/radius;
    SetShaderValue(surface,shadowLoc,&shadow,SHADER_UNIFORM_FLOAT);
    SetShaderValue(surface,aspectLoc,&aspect,SHADER_UNIFORM_FLOAT);
    SetShaderValue(surface,timberLoc,&timber,SHADER_UNIFORM_INT);
    SetShaderValue(surface,sizeLoc,(float[]){width,length},SHADER_UNIFORM_VEC2);
    SetShaderValue(surface,gridLoc,(float[]){(w-1)*.5f,(h-1)*.5f},SHADER_UNIFORM_VEC2);
    float marker[]={tone<0 ? -1.f : ((tone>>16)&255)/255.f, ((tone>>8)&255)/255.f, (tone&255)/255.f};
    SetShaderValue(surface,markerLoc,marker,SHADER_UNIFORM_VEC3);
    float c=cosf(angle), s=sinf(angle);
    SetShaderValue(surface,lightLoc,(float[]){c,s},SHADER_UNIFORM_VEC2);
    // Two biased five-bit offsets per stone, zero for an empty point.
    // Four points per uniform vector keeps this within WebGL 2 limits.
    int occupied[91*4] = {0};
    for (int i=0;i<w*h;i++) {
        if (cells[i]) occupied[19*(i/w)+i%w] = (16+offsets[2*i]) | ((16+offsets[2*i+1])<<5);
    }
    SetShaderValueV(surface,occupiedLoc,occupied,SHADER_UNIFORM_IVEC4,91);
    draw(body,(Vector3){0,-depth/2,0},(Vector3){width,depth,length},0);
    for (int i=0;i<w*h;i++) {
        if (!cells[i]) continue;
        float x=i%w-(w-1)*.5f, z=i/w-(h-1)*.5f;
        x+=offsets[2*i]*.01f;
        z+=offsets[2*i+1]*.01f;
        draw(stone,(Vector3){x,radius,z},(Vector3){.485f,radius,.485f},cells[i]*(i==last ? 3 : 1));
    }
}
