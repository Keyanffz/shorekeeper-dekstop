// Potongan GLSL yang disisipkan ke MeshBasicMaterial (lihat materials.js).

// Tarikan pipi digeser sebelum skinning, jadi ikut gerak kepala.
export const VERT_PARS = 'uniform vec3 pinchC, pinchV;\nuniform float pinchR;\nvarying vec3 vMmdNormal;\n';
export const VERT_MAIN = `vec3 pd = transformed - pinchC;
transformed += pinchV * exp(-dot(pd, pd) / (pinchR * pinchR));
#include <skinning_vertex>
#ifdef USE_SKINNING
  vMmdNormal = normalize(transformedNormal);
#else
  vMmdNormal = normalize(normalMatrix * normal);
#endif`;

// Warna tekstur × ramp toon menurut arah cahaya, lalu + / × sphere map untuk kilau. Dihitung di ruang gamma seperti MMD.
export const FRAG_PARS = 'uniform sampler2D toonMap, sphereMap;\nuniform vec3 mmdLight, mmdRim;\nuniform float mmdShadow;\nvarying vec3 vMmdNormal;\n';
export const FRAG_MAIN = `#include <alphatest_fragment>
#if defined(USE_MMD_TOON) || defined(USE_MMD_SPHERE)
  vec3 mmdN = normalize(vMmdNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 mmdC = sRGBTransferOETF(vec4(diffuseColor.rgb, 1.0)).rgb;
  #ifdef USE_MMD_TOON
    vec3 ramp = texture2D(toonMap, vec2(0.5 + 0.5 * dot(mmdN, mmdLight), 0.5)).rgb;
    mmdC *= max(mix(vec3(1.0), ramp, mmdShadow), 0.0);
    mmdC += mmdRim * pow(clamp(1.0 - mmdN.z, 0.0, 1.0), 3.0);
  #endif
  #ifdef USE_MMD_SPHERE
    vec3 sph = texture2D(sphereMap, mmdN.xy * 0.5 + 0.5).rgb;
    #ifdef MMD_SPHERE_MUL
      mmdC *= sph;
    #else
      mmdC += sph;
    #endif
  #endif
  diffuseColor.rgb = sRGBTransferEOTF(vec4(min(mmdC, 1.0), 1.0)).rgb;
#endif`;
