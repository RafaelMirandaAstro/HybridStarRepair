// Autor: Rafael Miranda
// Idea original y fundamento metodologico: Nacho Rodriguez. Desarrollo asistido por IA.
(function(){
// HybridStarRepair 0.12 doble evaluacion experimental | PixInsight | Script > Execute Script File
// Tres vistas principales lineales, mismo registro y escala, sin alfa.
// Original = antes de separar, SX y MLSE = las dos imagenes SIN estrellas.
// Salidas nuevas. No se copian metadatos ni solucion astrometrica.
// Ajustes iniciales experimentales para estrellas brillantes aisladas.
var radius=4,noiseLimit=0.72,maxStars=5000;

function median(a) {
   a.sort(function(x,y){return x-y;});
   return (a[(a.length-1)>>1]+a[a.length>>1])/2;
}
// Colores RGB lineales, sin STF. Un marcador por centro evaluado.
var colors=[[0,0,0],[1,1,1],[1,0,0],[1,0.42,0],[1,1,0],[0,0.25,1],[0.65,0,1],[0,1,0],[0,1,1]];
var reasons=['sin marca','aceptada','parche inseguro','textura incompatible','mejora insuficiente','anillos inestables','ajuste de fondo','sin deficit de textura'];
function repair(O,S,M,w,h,log) {
   var n=w*h, R=radius, mask=new Float32Array(n), candidates=[];
   // Maximo de la luz extraida por StarX por bloque. Umbral relativo al campo.
   function flux(i) {
      var v=0;
      for(var c=0;c<S.length;c++) v+=O[c][i]-S[c][i];
      return v/S.length;
   }
   var marks=new Uint8Array(n),distance=new Uint8Array(n);
   // Radio fijo de 4 px. En solapes prevalece el centro mas cercano.
   function mark(pos,code,detail){
      for(var dy=-4;dy<=4;dy++)for(var dx=-4;dx<=4;dx++){
         var d2=dy*dy+dx*dx,j=pos+dy*w+dx;
         if(d2<=16 && (!distance[j] || d2+1<distance[j])){
            marks[j]=code;distance[j]=d2+1;
         }
      }
      if(code!==1 && code!==8)log('Descarte ('+(pos%w)+', '+Math.floor(pos/w)+') '+reasons[code]+(detail?' | '+detail:''));
   }
   var edge=24, peak=0, below=0, empty=0, nonlocalCount=0, sparse=0;
   var noRing=0, unstable=0, texture=0, offsetFail=0, unsafe=0, insufficient=0;
   // Dos pasadas para no ordenar los bloques bajo el umbral.
   for(var yy=edge;yy<h-edge;yy++)
      for(var xx=edge;xx<w-edge;xx++) peak=Math.max(peak,flux(yy*w+xx));
   var cutoff=peak*0.001;
   for(var y=edge;y<h-edge;y+=R)
      for(var x=edge;x<w-edge;x+=R) {
         var best=0,p=0;
         for(var b=y;b<Math.min(y+R,h-edge);b++)
            for(var a=x;a<Math.min(x+R,w-edge);a++){
               var i=b*w+a,f=flux(i);
               if(f>best){best=f;p=i;}
            }
         if(!best)empty++; else if(best<cutoff)below++; else candidates.push({i:p,f:best});
      }
   candidates.sort(function(a,b){return b.f-a.f;});
   var tested=0,accepted=0,blocked=0,jobs=[];
   function lap(A,i){return A[i]-(A[i-1]+A[i+1]+A[i-w]+A[i+w])/4;}
   function sigma(Z,list){return median(list.map(function(i){return Math.abs(lap(Z,i));}))/0.754;}
   var extra=[],failedVote=0,failedRGB=0,targets=[];
   // Se mantiene la referencia de textura del anillo SX de HSR09.
   function secondVote(pos,ref){
      var small=[],large=[],votes=0,compatible=true,desc=[];
      for(var dy=-4;dy<=4;dy++)for(var dx=-4;dx<=4;dx++){
         var d=dx*dx+dy*dy;
         if(d<9)small.push(pos+dy*w+dx);
         if(d<25)large.push(pos+dy*w+dx);
      }
      for(var ch=0;ch<S.length;ch++){
         var a=sigma(S[ch],small)/ref[ch],b=sigma(M[ch],small)/ref[ch];
         var u=sigma(S[ch],large)/ref[ch],v=sigma(M[ch],large)/ref[ch];
         if(a<noiseLimit && Math.abs(b-1)<Math.abs(a-1) &&
            u<noiseLimit && Math.abs(v-1)<Math.abs(u-1))votes++;
         // Compatibilidad por canal en 69 muestras, no en las 25 del radio 3.
         if(!(v>0.65 && v<1.45))compatible=false;
         desc.push(v.toFixed(4));
      }
      var reason=votes<Math.ceil(S.length/2)?1:compatible?0:2;
      return {reason:reason,info:'votos comunes '+votes+'/'+S.length+' | MLSE r5 '+desc.join('/')};
   }
   for(var t=0;t<candidates.length && tested<maxStars;t++){
      var p=candidates[t].i,x=p%w,y=Math.floor(p/w),f=candidates[t].f;

      // Buscar maximos locales, incluso si hay otra estrella a menos de 64 px.
      var local=true,neighbors=0;
      for(var b=-4;b<=4;b++)for(var a=-4;a<=4;a++){
         var j=p+b*w+a,fl=flux(j);
         if(fl>f || (fl===f && j<p))local=false;
         if(a*a+b*b<=9 && fl>0.25*f)neighbors++;
      }
      if(!local){nonlocalCount++;continue;}
      if(neighbors<4){sparse++;continue;}
      tested++;
      // Comparar textura SX/MLSE por anillos separados 2 px hasta recuperar
      // el nivel exterior en dos anillos sucesivos.
      var limit=Math.min(90,x-2,y-2,w-x-3,h-y-3);
      var last=0,stable=0;
      for(var r=3;r<=limit-6;r+=2){
         var sa=0,sb=0;
         for(var k=0;k<64;k++){
            var angle=k*Math.PI/32,dist=r-0.5-(k%3);
            var idx=p+Math.round(dist*Math.cos(angle))+w*Math.round(dist*Math.sin(angle));
            for(var c=0;c<S.length;c++){
               sa+=Math.abs(lap(S[c],idx));sb+=Math.abs(lap(M[c],idx));
            }
         }
         if(sb>0 && sa<0.90*sb){last=r;stable=0;}
         else if(++stable>=2)break;
      }
      if(!last){noRing++;mark(p,7,'');blocked++;continue;}
      if(stable<2){unstable++;mark(p,5,'ultimo radio '+last);blocked++;continue;}
      R=last+4;
      var core=[],ring=[],patch=[];
      for(var b=-R-6;b<=R+6;b++)for(var a=-R-6;a<=R+6;a++){
         var d=Math.sqrt(a*a+b*b),i=p+b*w+a;
         if(d<Math.min(10,last*0.8))core.push(i);
         if(d>=R+1 && d<=R+6)ring.push(i);
         if(d<R)patch.push({i:i,d:d});
      }
      var refs=[],gain=[];var good=true,smooth=0;
      for(var c=0;c<S.length;c++){
         var A=S[c],B=M[c];
         // Escala robusta de alta frecuencia mediante diferencias de vecinos.
         var s=sigma(A,ring),m=sigma(B,ring),u=sigma(A,core),v=sigma(B,core);
         if(!(s>0 && m>0 && v/s>0.65 && v/s<1.45 && m/s>0.65 && m/s<1.45)){
            texture++;mark(p,3,'canal '+c+' radio '+R);good=false;break;
         }
         if(u/s<noiseLimit && Math.abs(v/s-1)<Math.abs(u/s-1))smooth++;
         var off=median(ring.map(function(i){return A[i]-B[i];}));
         refs.push(s);gain.push(Math.max(0.85,Math.min(1.15,s/v)));
         if(!(Math.abs(off)<4*s && Math.abs(median(core.map(function(i){return B[i]+off-A[i];})))<4*s)){
            offsetFail++;mark(p,6,'canal '+c+' radio '+R);good=false;break;
         }
         for(var k=0;k<patch.length;k++){
            var i=patch[k].i,z=B[i]+off;
            if(!(z>=0 && z<=1 && Math.abs(lap(B,i))<7*m &&
                 Math.abs(z-A[i])<10*s)){
               unsafe++;mark(p,2,'canal '+c+' radio '+R+' pixel ('+(i%w)+', '+Math.floor(i/w)+') '+(!(z>=0 && z<=1)?'fuera de rango':!(Math.abs(lap(B,i))<7*m)?'contraste local':'diferencia con SX'));good=false;break;
            }
         }
         if(!good)break;
      }
      if(!good){blocked++;continue;}
      if(smooth<Math.ceil(S.length/2)){
         var vote=secondVote(p,refs);
         if((x===668 && y===2239)||(x===670 && y===2250))
            targets.push('('+x+', '+y+') '+['CIAN','AMARILLO votos','AMARILLO compatibilidad'][vote.reason]+' | '+vote.info);
         if(vote.reason){
            if(vote.reason===1)failedVote++;else failedRGB++;
            insufficient++;blocked++;mark(p,4,vote.info);continue;
         }
         extra.push({p:p,r:R,gain:gain});mark(p,8,'');continue;
      }
      accepted++;mark(p,1,'');
      log('Centro ('+x+', '+y+') radio '+R+' ganancias '+gain.map(function(z){return z.toExponential(3);}).join(' / '));
      jobs.push({p:p,r:R,gain:gain});
   }
   // Prioridad absoluta a HSR09 incluso en el borde difuminado.
   var baseCount=accepted,protected09=new Uint8Array(n),newPixels=0;
   accepted+=extra.length;jobs=jobs.concat(extra);
   for(var t=0;t<jobs.length;t++){
      var job=jobs[t],R=job.r;
      for(var b=-R;b<=R;b++)for(var a=-R;a<=R;a++){
         var d=Math.sqrt(a*a+b*b),i=job.p+b*w+a;
         if(d>=R)continue;
         var alpha=d<=R-4?1:0.5+0.5*Math.cos(Math.PI*(d-R+4)/4);
         if(t<baseCount)protected09[i]=1;
         else if(protected09[i])continue;
         else if(!mask[i])newPixels++;
         mask[i]=Math.max(mask[i],alpha);
      }
   }
   // Descomposicion a trous de la diferencia MLSE-SX. Tres pasos
   // binomiales separables. Margen total 2*(1+2+4)=14 px.
   function blur(src,tmp,dst,N,step,pad){
      var end=N-pad,dy=step*N;
      for(var y=pad-2*step;y<end+2*step;y++)
         for(var x=pad;x<end;x++){
            var i=y*N+x;
            tmp[i]=(src[i-2*step]+4*src[i-step]+6*src[i]+4*src[i+step]+src[i+2*step])/16;
         }
      for(var y=pad;y<end;y++)for(var x=pad;x<end;x++){
         var i=y*N+x;
         dst[i]=(tmp[i-2*dy]+4*tmp[i-dy]+6*tmp[i]+4*tmp[i+dy]+tmp[i+2*dy])/16;
      }
   }
   var done=new Uint8Array(n),clipped=0;
   // Una copia por canal para que los solapes nunca realimenten la mezcla.
   for(var c=0;c<S.length;c++){
      var A=S[c],B=M[c],out=new Float64Array(A);
      if(c>0)done=new Uint8Array(n);
      for(var t=0;t<jobs.length;t++){
         var job=jobs[t],R=job.r,H=R+14,N=2*H+1,len=N*N;
         var D=new Float64Array(len),tmp=new Float64Array(len);
         var L1=new Float64Array(len),L2=new Float64Array(len),L3=new Float64Array(len);
         var cx=job.p%w,cy=Math.floor(job.p/w);
         for(var b=-H;b<=H;b++){
            var base=Math.max(0,Math.min(h-1,cy+b))*w;
            for(var a=-H;a<=H;a++){
               var i=base+Math.max(0,Math.min(w-1,cx+a));
               D[(b+H)*N+a+H]=B[i]-A[i];
            }
         }
         blur(D,tmp,L1,N,1,2);
         blur(L1,tmp,L2,N,2,6);
         blur(L2,tmp,L3,N,4,14);
         for(var b=-R;b<=R;b++)for(var a=-R;a<=R;a++){
            var d=Math.sqrt(a*a+b*b),i=job.p+b*w+a;
            if(d>=R || done[i] || (t>=baseCount && protected09[i]))continue;
            var alpha=d<=R-4?1:0.5+0.5*Math.cos(Math.PI*(d-R+4)/4);
            if(alpha+1e-7<mask[i])continue;
            done[i]=1;
            var k=(b+H)*N+a+H;
            // Se conserva la base de SX al excluir L3 de la correccion.
            var fine=D[k]-L1[k],mid=L1[k]-L2[k],wide=L2[k]-L3[k];
            var z=A[i]+mask[i]*(job.gain[c]*fine+mid+0.90*wide);
            if(z<0 || z>1)clipped++;
            out[i]=Math.max(0,Math.min(1,z));
         }
      }
      S[c]=out;
   }
   log('HSR12 | Base HSR09 '+baseCount+' | amarillos reevaluados '+(extra.length+insufficient)+' | cian '+extra.length+' | pixeles adicionales '+newPixels);
   log('HSR12 | Amarillos restantes '+insufficient+' | votos insuficientes '+failedVote+' | incompatibles r5 '+failedRGB);
   for(var q=0;q<targets.length;q++)log('HSR12 | '+targets[q]);
   log('HSR12 | Tres escalas 1, 2, 4 | Muestras limitadas al rango: '+clipped);
   log('Bloques 4x4 | sin pico positivo '+empty+' | bajo 0.1% '+below+' | candidatos '+candidates.length);
   log('Sin maximo local '+nonlocalCount+' | soporte insuficiente '+sparse+' | pendientes por limite '+(candidates.length-tested-sparse-nonlocalCount));
   log('Descartes por primer motivo: sin deficit de textura '+noRing+' | anillos inestables '+unstable+' | textura incompatible '+texture+' | ajuste de fondo '+offsetFail+' | parche inseguro '+unsafe+' | mejora insuficiente '+insufficient);
   log('Evaluadas '+tested+' | descartadas '+blocked+' | propuestas '+accepted);
   return {marks:marks,mask:mask,count:accepted};
}

function main(){
   console.show();
   console.writeln('HybridStarRepair 0.12 doble evaluacion experimental listo.');
   function findWindow(id){
      var windows=ImageWindow.windows;
      for(var j=0;j<windows.length;j++)
         if(windows[j].mainView.id===id)return windows[j];
      return null;
   }
   var views=[], ids=['Original','SX','MLSE'], missing=[];
   for(var j=0;j<ids.length;j++){
      var input=findWindow(ids[j]);
      if(input)views.push(input.mainView);
      else missing.push(ids[j]);
   }
   if(missing.length){
      console.writeln('Faltan vistas: '+missing.join(', ')+'.');
      return;
   }
   var ref=views[1].image,w=ref.width,h=ref.height,C=ref.numberOfChannels;
   if((C!==1 && C!==3)|| Math.min(w,h)<49)
      throw Error('Usa RGB o monocromo y un recorte mayor.');
   var rect=new Rect(0,0,w,h);
   var data=views.map(function(view){
      var im=view.image;
      if(im.width!==w||im.height!==h||im.numberOfChannels!==C||im.isColor!==(C===3))
         throw Error('Revisa dimensiones, canales y alfa.');
      var channels=[];
      for(var c=0;c<C;c++){
         var buf=new Float64Array(w*h);
         im.getSamples(buf,rect,c);channels.push(buf);
      }
      return channels;
   });
   var result=repair(data[0],data[1],data[2],w,h,function(s){console.writeln(s);});
   data[0]=data[2]=null;
   function output(name,planes,bits){
      var id=name,j=1;
      while(findWindow(id))id=name+'_'+j++;
      var win=new ImageWindow(w,h,planes.length,bits,true,planes.length===3,id);
      var view=win.mainView;
      view.beginProcess();
      try{for(var c=0;c<planes.length;c++)view.image.setSamples(planes[c],rect,c);}
      finally{view.endProcess();}
      win.show();
   }
   // Reutilizar un unico plano para escribir los tres canales.
   var mapId='HSR12_Diagnostico',suffix=1;
   while(findWindow(mapId))mapId='HSR12_Diagnostico_'+suffix++;
   var mapWin=new ImageWindow(w,h,3,32,true,true,mapId);
   var plane=new Float32Array(w*h),mv=mapWin.mainView;
   mv.beginProcess();
   try{
      for(var ch=0;ch<3;ch++){
         for(var k=0;k<plane.length;k++)plane[k]=colors[result.marks[k]][ch];
         mv.image.setSamples(plane,rect,ch);
      }
   }finally{mv.endProcess();}
   mapWin.show();
   console.writeln('Mapa sin STF. Marcadores de radio fijo 4 px. Coordenadas de imagen completa desde (0,0).');
   console.writeln('Blanco: HSR09 | cian: doble evaluacion | rojo: parche inseguro | naranja: textura incompatible | amarillo: mejora insuficiente');
   console.writeln('Azul: anillos inestables | morado: ajuste de fondo | verde: sin deficit | negro: sin marca');
   if(!result.count){console.writeln('Sin reparaciones. Solo se genera el mapa.');return;}
   output('HSR12_Mascara',[result.mask],32);
   output('HSR12_Prueba',data[1],64);
}
main();

})();
