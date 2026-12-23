// The viewer owns rules and input. This module only paints snapshots.
#include <emscripten.h>
#include <emscripten/html5.h>
#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"

static signed char cells[3*19*19];
static signed char *const offsets = cells + 19*19;
static Model body, doubleSided, oneSided;
static Shader surface;
static int eyeLoc, stoneLoc, neighborsLoc;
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
    "centroid out vec3 p,n;"
    "void main(){uv=vertexTexCoord; p=vertexPosition; n=vertexNormal; gl_Position=mvp*vec4(p,1.);}";

// Model-space shading keeps the grain attached to the block and the ink
// antialiased independently of board size.
static const char *fragment =
    "#version 300 es\n"
    "precision highp float; precision highp int; in vec2 uv; centroid in vec3 p,n; out vec4 color;"
    "uniform sampler2D texture0;"
    "uniform vec3 eye, stoneInfo; uniform vec4 neighbors;"
    "uniform float shadow, aspect; uniform vec3 marker; uniform ivec4 occupied[91];"
    "uniform vec2 gridExtent; uniform vec2 size; uniform vec2 turn; uniform int kind; uniform int timber;"
    "float hash(float t){return fract(sin(mod(t,4096.)*73.31)*4312.21);}"
    "float noise(float t){return mix(hash(floor(t)),hash(floor(t)+1.),smoothstep(0.,1.,fract(t)));}"
    "void main(){"
    " mat2 rot=mat2(turn.x,turn.y,-turn.y,turn.x);"
    " vec3 key=normalize(vec3(-.84,1.,-.58));"
    " if(kind==0){"
    "   vec2 q=p.xz*size;"
    // Continue the long grain over the front edge into curved growth rings.
    // Ease the change in slope at the tangent: tiny normal variations from
    // antialiasing should not produce a dark outline on the flat surface.
    "   vec3 surfaceN=normalize(n);"
    "   float bend=length(surfaceN.xz);"
    "   surfaceN.xz*=smoothstep(0.,.42,bend);"
    "   surfaceN=normalize(surfaceN);"
    "   float face=smoothstep(.72,.995,surfaceN.y);"
    "   float depth=(.5-p.y)*size.x*.067;"
    "   float u=q.x+.084*sin(q.y*.48+q.x*.7)+.035*sin(q.y*.91+q.x)+.016*noise(q.y);"
    "   u+=.12*noise(.57*u)+.033*noise(2.1*u+.14*q.y);"
    "   u+=depth*(.19+.037*q.x)+.08*depth*depth;"
    "   float fiber=18.*u+.21*noise(q.y*1.7+u);"
    "   float detail=1.-smoothstep(.55,1.9,fwidth(fiber));"
    "   float fine=mix(.5,noise(fiber),detail);"
    "   float grain=.095*noise(6.*u)+.062*fine+.078*noise(1.7*u);"
    "   vec3 wood=vec3(.992,.758,.377)-vec3(.82,.93,.71)*grain;"
    "   if(timber==1){"
    "     grain=.050*fine+.035*noise(6.*u)+.025*noise(1.6*u);"
    "     wood=vec3(.985,.842,.64)-vec3(.61,.85,1.)*grain;"
    "   }else if(timber==2){"
    "     float v=u+.22*sin(.55*u+.38*q.y)+.08*noise(.57*u);"
    "     grain=.095*noise(2.7*v)+.075*noise(13.*v)+.03*sin(31.*v)+.055*noise(v);"
    "     wood=vec3(.79,.52,.34)-vec3(.86,.76,.62)*grain;"
    "   }else if(timber==3){"
    "     wood=vec3(214.,183.,125.)/255.;"
    "   }"
    "   vec2 world=rot*q;"
    "   vec3 viewDir=normalize(eye-vec3(world.x,-depth,world.y));"
    "   vec3 halfDir=normalize(key+viewDir);"
    "   vec3 albedo=wood;"
    "   {"
    "     float relief=timber==3?0.:detail*(noise(fiber+.4)-fine);"
    "     vec3 normal=normalize(surfaceN+vec3(.067*relief,0.,.012*relief));"
    "     normal.xz=rot*normal.xz;"
    "     float diffuse=max(0.,dot(normal,key));"
    "     float sky=max(normal.y,0.);"
    "     wood*=mix(vec3(.58,.47,.39),vec3(.82),sky)+.25*diffuse;"
    "     wood*=1.-.19*smoothstep(.15,.5,-p.y);"
    // Satin finish: a wider light lobe across the fibers than along them.
    "     vec3 delta=normal-halfDir;"
    "     delta.xz=transpose(rot)*delta.xz;"
    "     float rough=timber==3?1.:.76+1.6*grain+.23*fine;"
    "     float satin=exp(-dot(delta*delta,vec3(4.,8.,14.))/rough);"
    "     float rim=pow(1.-clamp(dot(viewDir,normal),0.,1.),4.);"
    "     wood+=vec3(.92,.96,1.)*(.105*satin/rough+.075*rim*sky);"
    "   }"
    "   if(timber==3) wood=mix(wood,albedo,face);"
    // Derivatives must be evaluated before branching across the curved edge.
    "   vec2 dx=dFdx(q), dy=dFdy(q);"
    "   vec2 footprint=abs(dx)+abs(dy);"
    "   float aa=max(footprint.x,footprint.y)*.5;"
    "   if(face>0.){"
    "     vec3 bareWood=wood;"
    "     vec2 halfGrid=gridExtent;"
    "     vec2 local=fract(q+halfGrid+.5)-.5;"
    "     vec2 d=abs(local);"
    "     vec2 slope=d.x<d.y?vec2(local.x,0.):vec2(0.,local.y);"
    "     slope=clamp(slope/.025,-1.,1.);"
    "     float line=max(min(d.x,d.y),max(abs(q.x)-halfGrid.x,abs(q.y)-halfGrid.y));"
    "     float lineAA=(d.x<d.y?footprint.x:footprint.y)*.5;"
    "     float ink=1.-smoothstep(.025-lineAA,.025+lineAA,line);"
    "     float mid=halfGrid.x;"
    "     vec2 a=abs(q);"
    "     if(size.x==size.y && (mid>8.9 || abs(mid-6.)<.01 || abs(mid-4.)<.01)){"
    "       vec2 corner=abs(a-(mid-(mid<5.?2.:3.)));"
    "       float star=mid>8.9?length(min(a,corner)):min(length(a),length(corner));"
    "       float dotInk=1.-smoothstep(.091-aa,.091+aa,star);"
    "       slope=mix(slope,local/.091,dotInk);"
    "       ink=max(ink,dotInk);"
    "     }"
    // Raised lacquer catches a narrow strip of light. Limit the peak
    // and soften the relief as lines approach a single pixel.
    "     vec2 tilt=rot*slope*(.32*min(1.,.035/aa));"
    "     vec3 lacquer=normalize(vec3(tilt.x,1.,tilt.y));"
    "     float glint=pow(max(0.,dot(lacquer,halfDir)),56.);"
    "     vec3 inkColor=vec3(.085,.061,.045)+vec3(.16,.17,.18)*glint;"
    "     wood=mix(wood,inkColor,ink);"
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
    // Derive the mip level from the projected label footprint. The tile
    // and anchor jump between labels, so differentiate q before the branch.
    "       vec2 atlasScale=1./vec2(32.,2.);"
    "       vec2 atlasDx=(rot*dx)*atlasScale/.82;"
    "       vec2 atlasDy=(rot*dy)*atlasScale/.82;"
    "       float alpha=textureGrad(texture0,(tile+glyph)*atlasScale,atlasDx,atlasDy).a;"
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
    "       vec2 delta=cell-vec2(pos)-shift;"
    "       float contact=1.-smoothstep(.12,.55,length(delta));"
    "       float penumbra=1.-smoothstep(.25,.78,length(offsetCell-vec2(pos)-shift));"
    "       light*=(1.-shadow*.86*contact)*(1.-shadow*.78*penumbra);"
    "     }"
    "     wood=mix(vec3(.068,.038,.018),wood,light);"
    "     wood=mix(bareWood,wood,face);"
    "   }"
    "   color=vec4(wood,1.);"
    " } else {"
    "   vec3 normal=normalize(n*vec3(1.,aspect,1.));"
    "   normal.xz=rot*normal.xz;"
    // A broad overhead softbox and a cool grazing reflection. Use the actual
    // eye and scaled surface position so reflections move with the camera.
    "   vec2 loc=rot*(stoneInfo.xy+.485*p.xz);"
    "   vec3 viewDir=normalize(eye-vec3(loc.x,.485*(1.+p.y)/aspect,loc.y));"
    "   float diffuse=max(0.,dot(normal,key));"
    "   float grazing=1.-max(0.,dot(normal,viewDir));"
    "   vec3 halfDir=normalize(key+viewDir);"
    "   vec3 d=normal-halfDir;"
    "   float lobe=dot(d*d,vec3(.76,1.,1.5));"
    "   float seed=hash(stoneInfo.z+17.);"
    "   float sheen=exp(-lobe*(12.+4.*seed));"
    "   float window=exp(-lobe*(52.+12.*seed));"
    "   float edge=grazing*grazing*grazing;"
    "   float sky=smoothstep(-.4,.95,normal.y);"
    "   vec3 base,spec;"
    // Grain stays in local coordinates. Fade fine detail below pixel resolution.
    "   if(kind>0){"
    "     float fleck=fract(sin(dot(floor(p.xz*65.),vec2(12.13,71.7))+seed)*419.3);"
    "     base=vec3(.025,.028,.034)+vec3(.044,.058,.075)*diffuse+.034*sky;"
    "     base+=.014*(seed-.5)+.013*(fleck-.5);"
    "     spec=vec3(.81,.90,1.)*(.17*sheen+.065*window+.12*edge);"
    "   }else{"
    "     float a=6.283*seed;"
    "     vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;"
    "     float phase=43.*(q.x+.19*q.y*q.y+.025*sin(4.*q.x+q.y))+seed*21.;"
    "     float lines=pow(.5+.5*cos(phase),4.)*(1.-smoothstep(1.3,3.8,fwidth(phase)));"
    "     base=vec3(.53,.49,.45)+vec3(.28,.31,.34)*sky+.155*diffuse;"
    "     base+=.021*(seed-.5)-vec3(.023,.026,.031)*lines;"
    "     spec=vec3(.94,.97,1.)*(.058*sheen+.16*window+.105*edge);"
    "   }"
    // Wood bounce on the lower cap and soft occlusion near adjacent rims.
    "   vec3 bounce=timber==2?vec3(.10,.047,.022):vec3(.14,.086,.036);"
    "   base+=bounce*(1.-smoothstep(-.88,.18,normal.y));"
    "   vec4 sides=vec4(-p.x,p.x,-p.z,p.z);"
    "   float ao=dot(neighbors,smoothstep(.70,1.,sides));"
    "   float visibility=1.-shadow*(.26*ao+.32*smoothstep(.1,1.,-p.y));"
    "   base*=visibility;"
    "   spec*=visibility;"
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

// Revolve either profile around the vertical axis. The profile runs from
// -1 to 1 so the height slider changes neither footprint nor contact point.
static Mesh lensMesh(bool flatBase) {
    enum { rings=24, slices=40 };
    Mesh m={0};
    m.vertexCount=(rings+1)*slices;
    m.triangleCount=2*(rings-1)*slices;
    m.vertices=MemAlloc(3*m.vertexCount*sizeof(float));
    m.normals=MemAlloc(3*m.vertexCount*sizeof(float));
    m.indices=MemAlloc(3*m.triangleCount*sizeof(unsigned short));
    unsigned short *index=m.indices;
    for (int j=0;j<=rings;j++) {
        float r, y, radial, vertical;
        const int rim=6;
        if (flatBase && j<rim) {
            // Flat disk followed by a quarter ellipse tangent to the dome.
            float a=(PI/2)*fmaxf(0,j-1)/(rim-1);
            r=j==0 ? 0 : .88f+.12f*sinf(a);
            y=-1+.24f*(1-cosf(a));
            radial=.24f*sinf(a);
            vertical=-.12f*cosf(a);
        } else {
            float latitude=flatBase ? (PI/2)*(j-rim)/(rings-rim) : PI*(j/(float)rings-.5f);
            float t=sinf(latitude);
            r=fmaxf(0,cosf(latitude));
            // The profile derivative transforms the sphere normal by inverse transpose.
            float slope;
            if (flatBase) {
                y=-.76f+1.76f*t*(.46f+.54f*t);
                slope=1.76f*(.46f+1.08f*t);
            } else {
                y=t*(.30f+fabsf(t)*(1.12f-.42f*t*t));
                slope=.30f+fabsf(t)*(2.24f-1.68f*t*t);
            }
            radial=r;
            vertical=t/slope;
        }
        for (int k=0;k<slices;k++) {
            float a=2*PI*k/slices, c=cosf(a), s=sinf(a), x=r*c, z=r*s;
            int i=j*slices+k, next=j*slices+(k+1)%slices;
            Vector3 n=Vector3Normalize((Vector3){radial*c,vertical,radial*s});
            m.vertices[3*i]=x; m.vertices[3*i+1]=y; m.vertices[3*i+2]=z;
            m.normals[3*i]=n.x; m.normals[3*i+1]=n.y; m.normals[3*i+2]=n.z;
            if (j==rings) continue;
            if (j>0) { *index++=i; *index++=i+slices; *index++=next; }
            if (j<rings-1) { *index++=next; *index++=i+slices; *index++=next+slices; }
        }
    }
    UploadMesh(&m,false);
    return m;
}

// Subdivide only near the twelve edges. Project the six face grids onto
// a rounded box, with matching normals at the seams. The block depth is
// .067 times its width, so scale the vertical radius in model coordinates.
static Mesh boardMesh(void) {
    const float samples[]={-1,-.8f,-.6f,-.4f,-.2f,0,0,.2f,.4f,.6f,.8f,1};
    const float bevel[]={.006f,.006f/.067f,.006f};
    enum { count=sizeof(samples)/sizeof(samples[0]) };
    Mesh m={0};
    m.vertexCount=6*count*count;
    m.triangleCount=12*(count-1)*(count-1);
    m.vertices=MemAlloc(3*m.vertexCount*sizeof(float));
    m.normals=MemAlloc(3*m.vertexCount*sizeof(float));
    m.indices=MemAlloc(3*m.triangleCount*sizeof(unsigned short));
    unsigned short *index=m.indices;
    int vertexIndex=0;
    for (int axis=0;axis<3;axis++) for (int side=-1;side<=1;side+=2) {
        for (int j=0;j<count;j++) for (int i=0;i<count;i++,vertexIndex++) {
            // Reverse the first tangent on negative faces to preserve winding.
            int sample[3];
            sample[axis]=side>0 ? count-1 : 0;
            sample[(axis+1)%3]=side>0 ? i : count-1-i;
            sample[(axis+2)%3]=j;
            float length=sqrtf(1+samples[i]*samples[i]+samples[j]*samples[j]);
            for (int k=0;k<3;k++) {
                float normal=samples[sample[k]]/length;
                float sign=sample[k]<count/2 ? -1.f : 1.f;
                m.normals[3*vertexIndex+k]=normal;
                m.vertices[3*vertexIndex+k]=sign*(.5f-bevel[k])+normal*bevel[k];
            }
            if (i==count-1 || j==count-1) continue;
            int a=vertexIndex, b=a+count;
            *index++=a; *index++=a+1; *index++=b;
            *index++=b; *index++=a+1; *index++=b+1;
        }
    }
    UploadMesh(&m,false);
    return m;
}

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
    eyeLoc = GetShaderLocation(surface,"eye");
    stoneLoc = GetShaderLocation(surface,"stoneInfo");
    neighborsLoc = GetShaderLocation(surface,"neighbors");
    markerLoc = GetShaderLocation(surface,"marker");
    shadowLoc = GetShaderLocation(surface,"shadow");
    aspectLoc = GetShaderLocation(surface,"aspect");
    timberLoc = GetShaderLocation(surface,"timber");
    kindLoc = GetShaderLocation(surface,"kind");
    lightLoc = GetShaderLocation(surface,"turn");
    sizeLoc = GetShaderLocation(surface,"size");
    gridLoc = GetShaderLocation(surface,"gridExtent");
    body = model(boardMesh());
    body.materials[0].maps[MATERIAL_MAP_DIFFUSE].texture = coordinateTexture();
    doubleSided = model(lensMesh(false));
    oneSided = model(lensMesh(true));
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
                                float shadow, float thickness, int flatBase) {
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
    SetShaderValue(surface,eyeLoc,(float[]){eye.x,eye.y,eye.z},SHADER_UNIFORM_VEC3);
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
        // Stable finish per intersection, independent of move order and fuzzy placement.
        SetShaderValue(surface,stoneLoc,(float[]){x,z,(float)i},SHADER_UNIFORM_VEC3);
        float neighbors[]={i%w>0 && cells[i-1], i%w<w-1 && cells[i+1],
                           i>=w && cells[i-w], i+w<w*h && cells[i+w]};
        SetShaderValue(surface,neighborsLoc,neighbors,SHADER_UNIFORM_VEC4);
        draw(flatBase ? oneSided : doubleSided,(Vector3){x,radius,z},(Vector3){.485f,radius,.485f},cells[i]*(i==last ? 3 : 1));
    }
}
