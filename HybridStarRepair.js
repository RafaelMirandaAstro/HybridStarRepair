#feature-id Utilities > HybridStarRepair
// Autor: Rafael Miranda
// Idea original y fundamento metodologico: Ignacio Rodriguez Fernandez. Desarrollo asistido por IA.
(function(){
// HybridStarRepair 0.3 | PixInsight | Script > Execute Script File
// Tres vistas principales lineales, mismo registro y escala, sin alfa.
// Original = antes de separar, SX y MLSE = las dos imagenes SIN estrellas.
// Salidas nuevas. No se copian metadatos ni solucion astrometrica.
// Ajustes iniciales experimentales para estrellas brillantes aisladas.
var radius=8,noiseLimit=0.72,maxStars=1500;

function median(a) {
   a.sort(function(x,y){return x-y;});
   return (a[(a.length-1)>>1]+a[a.length>>1])/2;
}
function repair(O,S,M,w,h,log) {
   var n=w*h, R=radius, mask=new Float32Array(n), candidates=[];
   // Maximo de la luz extraida por StarX por bloque. Umbral relativo al campo.
   function flux(i) {
      var v=0;
      for(var c=0;c<S.length;c++) v+=O[c][i]-S[c][i];
      return v/S.length;
   }
   var edge=24;
   for(var y=edge;y<h-edge;y+=R)
      for(var x=edge;x<w-edge;x+=R) {
         var best=0,p=0;
         for(var b=y;b<Math.min(y+R,h-edge);b++)
            for(var a=x;a<Math.min(x+R,w-edge);a++){
               var i=b*w+a,f=flux(i);
               if(f>best){best=f;p=i;}
            }
         if(best>0)candidates.push({i:p,f:best});
      }
   candidates.sort(function(a,b){return b.f-a.f;});
   var tested=0,accepted=0,blocked=0,jobs=[];
   function lap(A,i){return A[i]-(A[i-1]+A[i+1]+A[i-w]+A[i+w])/4;}
   function sigma(Z,list){return median(list.map(function(i){return Math.abs(lap(Z,i));}))/0.754;}
   for(var t=0;t<candidates.length && tested<maxStars;t++){
      var p=candidates[t].i,x=p%w,y=Math.floor(p/w),f=candidates[t].f;
      if(f<candidates[0].f*0.01)break;
      // Buscar maximos locales, incluso si hay otra estrella a menos de 64 px.
      var local=true,neighbors=0;
      for(var b=-4;b<=4;b++)for(var a=-4;a<=4;a++){
         var j=p+b*w+a,fl=flux(j);
         if(fl>f || (fl===f && j<p))local=false;
         if(a*a+b*b<=9 && fl>0.25*f)neighbors++;
      }
      if(!local || neighbors<4)continue;
      tested++;
      // Comparar textura SX/MLSE por anillos de 3 px hasta recuperar
      // el nivel exterior en dos anillos sucesivos.
      var limit=Math.min(60,x-2,y-2,w-x-3,h-y-3);
      var last=0,stable=0;
      for(var r=6;r<=limit-6;r+=3){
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
      if(!last || stable<2){blocked++;continue;}
      R=last+4;
      var core=[],ring=[],patch=[];
      for(var b=-R-6;b<=R+6;b++)for(var a=-R-6;a<=R+6;a++){
         var d=Math.sqrt(a*a+b*b),i=p+b*w+a;
         if(d<Math.min(10,last*0.8))core.push(i);
         if(d>=R+1 && d<=R+6)ring.push(i);
         if(d<R)patch.push({i:i,d:d});
      }
      var delta=[];var good=true,smooth=0;
      for(var c=0;c<S.length;c++){
         var A=S[c],B=M[c];
         // Escala robusta de alta frecuencia mediante diferencias de vecinos.
         var s=sigma(A,ring),m=sigma(B,ring),u=sigma(A,core),v=sigma(B,core);
         if(!(s>0 && m>0 && v/s>0.65 && v/s<1.45 && m/s>0.65 && m/s<1.45)){
            good=false;break;
         }
         if(u/s<noiseLimit && Math.abs(v/s-1)<Math.abs(u/s-1))smooth++;
         var off=median(ring.map(function(i){return A[i]-B[i];}));
         delta.push(off);
         if(!(Math.abs(off)<4*s && Math.abs(median(core.map(function(i){return B[i]+off-A[i];})))<4*s)){
            good=false;break;
         }
         for(var k=0;k<patch.length;k++){
            var i=patch[k].i,z=B[i]+off;
            if(!(z>=0 && z<=1 && Math.abs(lap(B,i))<7*m &&
                 Math.abs(z-A[i])<10*s)){
               good=false;break;
            }
         }
         if(!good)break;
      }
      if(!good || smooth<Math.ceil(S.length/2)){blocked++;continue;}
      accepted++;
      log('Centro ('+x+', '+y+') radio '+R+' ajustes '+delta.map(function(z){return z.toExponential(3);}).join(' / '));
      jobs.push({p:p,r:R,delta:delta});
   }
   // Aplicar al final. En solapes gana el mayor peso, sin doble mezcla.
   for(var t=0;t<jobs.length;t++){
      var job=jobs[t],R=job.r;
      for(var b=-R;b<=R;b++)for(var a=-R;a<=R;a++){
         var d=Math.sqrt(a*a+b*b),i=job.p+b*w+a;
         if(d>=R)continue;
         var alpha=d<=R-4?1:0.5+0.5*Math.cos(Math.PI*(d-R+4)/4);
         mask[i]=Math.max(mask[i],alpha);
      }
   }
   var done=new Uint8Array(n);
   for(var t=0;t<jobs.length;t++){
      var job=jobs[t],R=job.r;
      for(var b=-R;b<=R;b++)for(var a=-R;a<=R;a++){
         var d=Math.sqrt(a*a+b*b),i=job.p+b*w+a;
         if(d>=R || done[i])continue;
         var alpha=d<=R-4?1:0.5+0.5*Math.cos(Math.PI*(d-R+4)/4);
         if(alpha+1e-7<mask[i])continue;
         done[i]=1;
         for(var c=0;c<S.length;c++)S[c][i]+=alpha*(M[c][i]+job.delta[c]-S[c][i]);
      }
   }
   log('Evaluadas '+tested+' | descartadas '+blocked+' | propuestas '+accepted);
   return {mask:mask,count:accepted};
}

function main(){
   console.show();
   console.writeln('HybridStarRepair 0.3 listo.');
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
   if((C!==1 && C!==3)|| Math.min(w,h)<6*radius)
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
   if(!result.count){console.writeln('Sin candidatos fiables. No se ha generado ninguna salida.');return;}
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
   output('HSR03_Mascara',[result.mask],32);
   output('HSR03_Prueba',data[1],64);
}
main();

})();
