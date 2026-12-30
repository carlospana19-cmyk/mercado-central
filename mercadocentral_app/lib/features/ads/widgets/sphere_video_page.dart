import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';
import 'sphere_guide.dart';
import 'sphere_video_track.dart';
import 'spin_recording.dart';
import 'tour_viewer.dart';

/// Guided MP4 capture, one automatic keyframe per region. The saved photos
/// from V29 are not required and the video is never uploaded automatically.
class SphereVideoPage extends StatefulWidget {
  const SphereVideoPage({super.key});
  @override
  State<SphereVideoPage> createState() => _SphereVideoPageState();
}

class _SphereVideoPageState extends State<SphereVideoPage>
    with WidgetsBindingObserver {
  static const api = MethodChannel('mercadoscentral/sphere');
  static const events = EventChannel('mercadoscentral/spherePose');
  CameraController? camera;
  StreamSubscription? subscription;
  Timer? freshness, deadline;
  final watch = Stopwatch();
  List<double>? pose, sensorLens, guideLens, actualLens;
  List<SphereTarget> plan = [];
  final frames = <Map<String,Object>>[];
  final videos = <XFile>[];
  SphereVideoTrack? track;
  XFile? pendingVideo, output, closingPhoto;
  int pendingElapsed = 0;
  int batchStart = 0;
  int? replaceIndex;
  double origin = 0;
  double? progress;
  bool busy = false, recording = false, closingConfirmed = false;
  bool failed = false, disposed = false, interrupted = false, sharing = false;
  bool compact = false, closureInconclusive = false;
  int weakViews = 0;
  String? error, stage, session;
  SphereTarget? get nextTarget => recording ? track?.target
      : replaceIndex != null ? plan[replaceIndex!]
      : frames.length < plan.length ? plan[frames.length]
      : plan.isNotEmpty && !closingConfirmed ? plan.first : null;
  bool get complete => plan.isNotEmpty && frames.length == plan.length &&
      replaceIndex == null && closingConfirmed;
  bool get startReady => pose != null && canFixSphereStart(pose!);
  bool get active => mounted && !disposed;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    api.setMethodCallHandler((call) async {
      if (!active || call.method != 'composeProgress' ||
          call.arguments is! Map || call.arguments['session'] != session) return;
      final value = call.arguments['value'];
      if (value is num && value.isFinite) {
        setState(() => progress = value.toDouble().clamp(0.0,1.0));
      }
    });
    unawaited(open());
  }

  Future<void> open() async {
    CameraController? c;
    try {
      final back = (await availableCameras())
          .firstWhere((c) => c.lensDirection == CameraLensDirection.back);
      final optics = await api.invokeListMethod<double>('lens', {'id':back.name});
      if (optics == null || optics.length != 2 ||
          optics.any((v) => !v.isFinite || v < .2 || v > 4)) {
        throw StateError('Optics unavailable');
      }
      c = CameraController(back, ResolutionPreset.high, enableAudio:false);
      await c.initialize();
      await c.lockCaptureOrientation(DeviceOrientation.portraitUp);
      final size = c.value.previewSize;
      if (size == null) throw StateError('Preview unavailable');
      if (!active) { await c.dispose(); return; }
      setState(() {
        camera = c;
        sensorLens = optics;
        guideLens = sphereVideoLens(optics,
            math.min(size.width,size.height)/math.max(size.width,size.height));
      });
      subscription = events.receiveBroadcastStream().listen(onPose,
          onError: (Object _) => sensorLost(), onDone: sensorLost);
    } catch (_) {
      await c?.dispose();
      if (active) setState(() => failed = true);
    }
  }

  void sensorLost() {
    if (!active) return;
    setState(() {pose = null; failed = true;});
    if (recording) unawaited(stop(interruptedCapture:true));
  }

  void onPose(dynamic value) {
    if (!active || value is! List || value.length != 9 ||
        value.any((v) => v is! num || !v.isFinite)) return;
    final matrix = value.map((v) => (v as num).toDouble()).toList();
    setState(() => pose = matrix);
    freshness?.cancel();
    freshness = Timer(const Duration(milliseconds:500), () {
      if (active) setState(() => pose = null);
    });
    if (recording && track!.add(watch.elapsedMilliseconds,matrix)) {
      unawaited(HapticFeedback.selectionClick());
      if (track!.complete) unawaited(stop());
    }
  }

  Future<void> start() async {
    if (!active || busy || recording || failed || camera == null ||
        sensorLens == null || guideLens == null || pendingVideo != null ||
        closingPhoto != null || complete || pose == null) return;
    if (plan.isEmpty && !startReady) return;
    if (videos.length >= 12) {
      setState(() => error=context.tr('Se alcanzó el límite de clips. Guarda el material antes de reiniciar.',
          'Clip limit reached. Save your material before restarting.'));
      return;
    }
    if (plan.isEmpty) {
      origin = horizontalStartTarget(pose!).yaw;
      plan = sphereTargets(origin,guideLens!);
      if (plan.length > 120) {
        setState(() {plan=[]; error=context.tr('La cámara no ofrece suficiente campo de visión.',
            'The camera field of view is too narrow.');});
        return;
      }
    }
    batchStart = frames.length;
    final targets = replaceIndex != null
        ? [plan[replaceIndex!]]
        : [...plan.skip(frames.length), if (!closingConfirmed) plan.first];
    if (targets.isEmpty) return;
    final c = camera!;
    interrupted = false;
    setState(() {track=SphereVideoTrack(targets);busy=true;error=null;stage='start';});
    try {
      await c.startVideoRecording();
      if (!active) {
        if (c.value.isRecordingVideo) await discardSpinFile(await c.stopVideoRecording());
        return;
      }
      watch..reset()..start();
      setState(() {recording=true;busy=false;stage=null;});
      deadline=Timer(const Duration(seconds:240), () => unawaited(stop(interruptedCapture:true)));
      if (interrupted) unawaited(stop(interruptedCapture:true));
    } catch (_) {
      if (active) setState(() {busy=false;stage=null;error=context.tr(
          'No se pudo iniciar el video. Revisa los permisos de cámara y el espacio.',
          'Could not start recording. Check camera permissions and storage.');});
    }
  }

  Future<void> stop({bool interruptedCapture=false}) async {
    if (!recording || busy || camera == null) return;
    final c=camera!;
    deadline?.cancel();
    watch.stop();
    final elapsed=watch.elapsedMilliseconds;
    setState(() {recording=false;busy=true;stage='extract';});
    try {
      final clip=await c.stopVideoRecording();
      if (!active) {await discardSpinFile(clip);return;}
      videos.add(clip);
      pendingElapsed=elapsed;
      if (track!.groups.isEmpty) {
        setState(() => error=context.tr('Video guardado; todavía no hay zonas estables. Continúa desde el mismo punto.',
            'Video saved; no stable regions yet. Continue from the same position.'));
        return;
      }
      pendingVideo=clip;
      await extract();
      if (active && interruptedCapture && output == null && !complete) {
        setState(() => error ??= context.tr('Video guardado. Continúa con las zonas restantes.',
            'Video saved. Continue with the remaining regions.'));
      }
    } catch (_) {
      if (active) setState(() => error=context.tr('No se pudo terminar el video. Reintenta o guarda los clips disponibles.',
          'Could not finish recording. Retry or save available clips.'));
    } finally {
      if (active) setState(() {busy=false;stage=null;});
    }
  }

  Future<void> extract() async {
    final clip=pendingVideo;
    final batch=track;
    if (clip == null || batch == null) return;
    final decoded=<Map<String,Object>>[];
    var committed=false;
    try {
      final result=await api.invokeMapMethod<String,dynamic>('extractVideo',{
        'path':clip.path,'elapsedMs':pendingElapsed,'groups':batch.groups,
        'sensor':sensorLens,
      });
      if(result==null) throw const FormatException();
      final rows=(result['frames'] as List).cast<Map>();
      for(final row in rows) {
        final path=row['path'] as String;
        decoded.add({'path':path,'matrix':(row['matrix'] as List).cast<double>().toList()});
      }
      final optics=(result['lens'] as List).cast<double>().toList();
      if(decoded.length!=batch.groups.length || optics.length!=2 ||
          optics.any((v)=>!v.isFinite || v<.15 || v>4)) throw const FormatException();
      if(!active) return;
      if(actualLens!=null && List.generate(2,(i)=>(optics[i]/actualLens![i]-1).abs()).any((v)=>v>.025)) {
        throw const FormatException('Video field of view changed');
      }
      if(actualLens==null) {
        // Validate that the plan generated using the preview does not have
        // fewer zones than needed for the video crop. If it does, compose's
        // true pixel coverage check may request an extra region.
        actualLens=optics;
      }
      setState(() {
        final repair=replaceIndex;
        if(repair!=null) {
          final old=frames[repair]['path']! as String;
          frames[repair]=decoded.single;
          unawaited(discardSpinFile(XFile(old)));
          if(repair==0) closingConfirmed=false;
          replaceIndex=null;
        } else {
          final remaining=plan.length-batchStart;
          final added=math.min(remaining,decoded.length);
          frames.addAll(decoded.take(added));
          if(decoded.length>added) closingPhoto=XFile(decoded.last['path']! as String);
        }
        committed=true;
        pendingVideo=null;
        error=null;
      });
      if(closingPhoto!=null) await verifyClosure();
      if(complete) await compose();
    } catch (_) {
      if(active) setState(() => error=context.tr(
          'No se pudieron extraer o sincronizar los fotogramas. El MP4 sigue guardado. Puedes reintentar o compartirlo.',
          'Could not extract or synchronise frames. The MP4 is retained. Retry or share it.'));
    } finally {
      if(!committed) for(final f in decoded) {
        await discardSpinFile(XFile(f['path']! as String));
      }
    }
  }

  Future<void> retryExtract() async {
    if(busy || pendingVideo==null) return;
    setState(() {busy=true;stage='extract';error=null;});
    try {await extract();}
    finally {if(active) setState(() {busy=false;stage=null;});}
  }

  Future<void> verifyClosure() async {
    final photo=closingPhoto;
    closureInconclusive=false;
    if(photo==null || frames.isEmpty) return;
    try {
      final result=await api.invokeMethod<bool>('verifyClosure',{
        'first':frames.first['path'],'last':photo.path,
      });
      if(!active) return;
      if(result==true) {
        setState(() {closingConfirmed=true;closingPhoto=null;});
        await discardSpinFile(photo);
      } else {
        closureInconclusive=result==false;
        setState(() => error=context.tr(
            'La posición coincide, pero la imagen del cierre no se verificó. Compara el inicio y el cierre.',
            'Orientation matches, but the closing image was not verified. Compare start and closure.'));
      }
    } catch (_) {
      if(active) setState(() => error=context.tr('No se pudo verificar el cierre. Repite únicamente el cierre.',
          'Closure could not be verified. Retake only the ending.'));
    }
  }

  Future<void> compareClosure() async {
    if(busy || closingPhoto==null || frames.isEmpty) return;
    final photo=closingPhoto!;
    if(!closureInconclusive) {
      setState(() {closingPhoto=null;closingConfirmed=false;error=null;});
      await discardSpinFile(photo);
      return;
    }
    final accepted=await showDialog<bool>(context:context,builder:(dialog)=>AlertDialog(
      title:Text(context.tr('¿Es el mismo lugar?', 'Is this the same spot?')),
      content:Column(mainAxisSize:MainAxisSize.min,children:[
        Text(context.tr('Confirma solo si las dos imágenes muestran el mismo lugar y orientación.',
            'Confirm only if both images show the same place and orientation.')),
        const SizedBox(height:12),
        Row(children:[
          Expanded(child:Column(children:[Text(context.tr('Inicio','Start')),
            Image.file(File(frames.first['path']! as String),height:150,fit:BoxFit.contain)])),
          Expanded(child:Column(children:[Text(context.tr('Cierre','End')),
            Image.file(File(photo.path),height:150,fit:BoxFit.contain)])),
        ]),
      ]),
      actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog,false),child:Text(context.tr('Repetir cierre','Retake closure'))),
        FilledButton(onPressed:()=>Navigator.pop(dialog,true),child:Text(context.tr('Confirmar','Confirm'))),
      ],
    ));
    if(!active || accepted==null) return;
    setState(() {closingPhoto=null;closingConfirmed=accepted;error=null;});
    await discardSpinFile(photo);
    if(accepted) await retryCompose();
  }

  Future<void> compose() async {
    if(!complete || actualLens==null) return;
    final token=DateTime.now().microsecondsSinceEpoch.toString();
    setState(() {stage='compose';session=token;progress=0;error=null;});
    try {
      final r=await api.invokeMapMethod<String,dynamic>('compose',{
        'frames':frames,'lens':actualLens,'origin':origin,'session':token,'compact':compact,
      });
      if(!active) {
        final path=r?['path'];if(path is String) await discardSpinFile(XFile(path));
        return;
      }
      if(r?['status']=='complete' && r?['path'] is String) {
        setState(() {output=XFile(r!['path'] as String);weakViews=r['weakViews'] as int? ?? 0;});
      } else if(r?['status']=='missing' && plan.length<120) {
        final yaw=r?['yaw'],pitch=r?['pitch'];
        if(yaw is! num || pitch is! num || !yaw.isFinite || !pitch.isFinite ||
           pitch.abs()>math.pi/2) throw const FormatException();
        setState(() {
          plan.add(SphereTarget(yaw.toDouble(),pitch.toDouble()));
          error=context.tr('Falta una zona. Graba únicamente esa zona; las anteriores se conservan.',
              'One area is missing. Record only that area; the earlier video frames are retained.');
        });
      } else {
        setState(() => error=context.tr('La cobertura no está completa. Guarda los originales; no se publicará una esfera incompleta.',
            'Coverage is incomplete. Save the originals; an incomplete sphere will not be published.'));
      }
    } on PlatformException catch(e) {
      if(!active) return;
      setState(() {
        if(e.details is int && (e.details as int)>=0 && (e.details as int)<frames.length) {
          replaceIndex=e.details as int;
          error=context.tr('Graba de nuevo solo la zona indicada.', 'Record only the indicated area again.');
        } else {
          compact=const ['sphere_memory','sphere_size','compose_processing'].contains(e.code);
          error=context.tr('La unión no pudo completarse (${e.code}). Los videos y fotogramas se conservan.',
              'Joining could not complete (${e.code}). Videos and frames are retained.');
        }
      });
    } catch (_) {
      if(active) setState(() => error=context.tr('No se pudo completar la unión. Conserva los videos.',
          'Could not finish joining. Keep the videos.'));
    } finally {
      if(active) setState(() {session=null;progress=null;stage=null;});
    }
  }

  Future<void> retryCompose() async {
    if(busy || !complete) return;
    setState(()=>busy=true);
    try {await compose();}
    finally {if(active) setState(()=>busy=false);}
  }

  Future<void> shareOriginals({bool zip=false}) async {
    if(busy || recording || (zip ? frames.isEmpty : videos.isEmpty)) return;
    final ok=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
      title:Text(context.tr('Guardar originales','Save originals')),
      content:Text(context.tr('Los archivos pueden mostrar espacios privados. Solo se compartirán con el destinatario que elijas.',
          'Files may show private spaces. They are shared only with the recipient you choose.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(context.tr('Cancelar','Cancel'))),
        FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(context.tr('Continuar','Continue')))],
    ));
    if(ok!=true || !active) return;
    sharing=true;
    setState(()=>busy=true);
    try {
      if(zip) {
        final path=await api.invokeMethod<String>('exportCapture',{
          'frames':frames,'lens':actualLens,'origin':origin,'closure':complete,
        });
        if(path!=null && active) await SharePlus.instance.share(ShareParams(files:[XFile(path,mimeType:'application/zip')]));
      } else {
        await SharePlus.instance.share(ShareParams(files:videos.map((f)=>XFile(f.path,mimeType:'video/mp4')).toList()));
      }
    } catch (_) {
      if(active) setState(()=>error=context.tr('No se pudieron compartir los originales.', 'Could not share originals.'));
    } finally {
      sharing=false;
      if(active)setState(()=>busy=false);
    }
  }

  Future<void> reset() async {
    if(busy || recording) return;
    final ok=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
      title:Text(context.tr('¿Reiniciar captura?','Restart capture?')),
      content:Text(context.tr('Guarda los videos antes de reiniciar. Se eliminarán los archivos temporales de esta sesión.',
          'Save videos before restarting. Temporary files from this session will be removed.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(context.tr('Cancelar','Cancel'))),
        FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(context.tr('Reiniciar','Restart')))],
    ));
    if(ok!=true || !active) return;
    setState(() {
      clearFiles();
      plan=[];frames.clear();videos.clear();track=null;pendingVideo=null;
      closingPhoto=null;output=null;actualLens=null;replaceIndex=null;
      closingConfirmed=false;compact=false;weakViews=0;error=null;
    });
  }

  void clearFiles() {
    for(final f in frames) {unawaited(discardSpinFile(XFile(f['path']! as String)));}
    for(final f in videos) {unawaited(discardSpinFile(f));}
    if(closingPhoto!=null) unawaited(discardSpinFile(closingPhoto!));
    if(output!=null) unawaited(discardSpinFile(output!));
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if(sharing || disposed) return;
    if(state==AppLifecycleState.inactive || state==AppLifecycleState.paused) {
      interrupted=true;
      if(recording) unawaited(stop(interruptedCapture:true));
    }
  }

  @override
  void dispose() {
    disposed=true;
    WidgetsBinding.instance.removeObserver(this);
    freshness?.cancel();deadline?.cancel();
    unawaited(subscription?.cancel());
    api.setMethodCallHandler(null);
    final c=camera;
    if(c!=null) unawaited(() async {
      try {if(c.value.isRecordingVideo) await discardSpinFile(await c.stopVideoRecording());}
      catch (_) {} finally {await c.dispose();}
    }());
    clearFiles();
    super.dispose();
  }

  Offset? marker(SphereTarget? target) {
    if(target==null || pose==null || guideLens==null) return null;
    final p=pose!,d=target.direction;
    final x=p[0]*d[0]+p[3]*d[1]+p[6]*d[2];
    final y=p[1]*d[0]+p[4]*d[1]+p[7]*d[2];
    final z=-(p[2]*d[0]+p[5]*d[1]+p[8]*d[2]);
    if(z<.05) return Offset(x>=0?1:-1,-y.clamp(-1.0,1.0));
    return Offset((x/z/(guideLens![0]/2)).clamp(-1.0,1.0),
        (-y/z/(guideLens![1]/2)).clamp(-1.0,1.0));
  }

  @override
  Widget build(BuildContext context) {
    final c=camera;
    final t=nextTarget;
    final m=marker(t);
    final aligned=pose!=null && t!=null && cameraDistance(pose!,t)<.085;
    final count=recording ? math.min(plan.length,frames.length+(track?.groups.length??0)) : frames.length;
    final cue=m==null?null:directionCue(m.dx,m.dy);
    final label=t==null?context.tr('Preparación','Preparation'):
        t.pitch>.1?context.tr('Techo','Ceiling'):t.pitch<-.1?context.tr('Piso','Floor'):
        count>=plan.length?context.tr('Cierre','Closure'):context.tr('Paredes','Walls');
    final direction=switch(cue) {
      SphereCue.left => context.tr('Gira a la izquierda','Turn left'),
      SphereCue.right => context.tr('Gira a la derecha','Turn right'),
      SphereCue.up => context.tr('Apunta hacia arriba','Aim higher'),
      SphereCue.down => context.tr('Apunta hacia abajo','Aim lower'),
      null => context.tr('Busca la zona indicada','Find the indicated area'),
    };
    final cueIcon=switch(cue) {
      SphereCue.left => Icons.arrow_back, SphereCue.right => Icons.arrow_forward,
      SphereCue.up => Icons.arrow_upward, SphereCue.down => Icons.arrow_downward,
      null => Icons.adjust,
    };
    final readyToUse=output!=null && weakViews<=frames.length~/6;
    return PopScope(
      canPop:!busy&&!recording,
      child:Scaffold(
        appBar:AppBar(title:Text(context.tr('Video 360° guiado','Guided 360° video')),actions:[
          if(videos.isNotEmpty) IconButton(onPressed:busy||recording?null:()=>shareOriginals(),icon:const Icon(Icons.download),tooltip:context.tr('Guardar videos','Save videos')),
          if(frames.isNotEmpty) IconButton(onPressed:busy||recording?null:()=>shareOriginals(zip:true),icon:const Icon(Icons.folder_zip_outlined),tooltip:context.tr('Guardar fotogramas','Save frames')),
        ]),
        body:SafeArea(child:Column(children:[
          Expanded(child:output!=null ? TourViewer(points:[TourPoint.local('360°',output!)])
            : ColoredBox(color:Colors.black,child:Center(child:
              busy ? Column(mainAxisSize:MainAxisSize.min,children:[
                const CircularProgressIndicator(color:Colors.white),
                const SizedBox(height:12),
                Text(stage=='compose'?context.tr('Uniendo imágenes','Joining images'):
                    stage=='start'?context.tr('Iniciando video…','Starting video…'):
                    context.tr('Eligiendo fotogramas…','Selecting video frames…'),
                    style:const TextStyle(color:Colors.white)),
              ]) : failed ? Text(context.tr('Cámara o sensor no disponible','Camera or sensor unavailable'),style:const TextStyle(color:Colors.white))
              : c==null ? const CircularProgressIndicator()
              : CameraPreview(c,child:Stack(alignment:Alignment.center,children:[
                if(recording) const Positioned(top:10,left:10,child:Chip(label:Text('● REC'),backgroundColor:Colors.redAccent)),
                Container(width:58,height:58,decoration:BoxDecoration(shape:BoxShape.circle,
                  border:Border.all(color:aligned?Colors.greenAccent:Colors.redAccent,width:3)),
                  child:Icon(aligned?Icons.check:Icons.add,color:aligned?Colors.greenAccent:Colors.redAccent)),
                if(m!=null&&!aligned) Align(alignment:Alignment(m.dx*.85,m.dy*.85),
                  child:const Icon(Icons.adjust,color:Colors.amberAccent,size:40)),
                if(recording&&!aligned) Align(alignment:const Alignment(0,.35),
                  child:CircleAvatar(backgroundColor:Colors.black54,child:Icon(cueIcon,color:Colors.white))),
              ])),
            ))),
          Padding(padding:const EdgeInsets.all(12),child:Column(mainAxisSize:MainAxisSize.min,children:[
            if(output!=null) Text(readyToUse?context.tr('Revisa techo, piso y uniones antes de usar.','Check ceiling, floor and seams before using.'):
              context.tr('Vista de prueba: demasiadas zonas con coincidencias débiles. No se puede publicar.','Draft: too many weakly matched areas. Cannot publish.'),textAlign:TextAlign.center)
            else if(plan.isEmpty) Text(context.tr('Graba desde un solo punto. Mantén el móvil vertical y apunta al frente. Sigue la guía despacio; no necesitas tomar fotos.',
                'Record from one spot. Keep the phone upright and aim forward. Follow the guide slowly; no photos to tap.'),textAlign:TextAlign.center)
            else if(recording) Text(pose==null?context.tr('Esperando sensor…','Waiting for sensor…'):
              aligned?context.tr('Mantén un instante. Captura automática.','Hold briefly. Automatic capture.'):direction,
              textAlign:TextAlign.center,style:TextStyle(color:aligned?Colors.green.shade800:null,fontWeight:FontWeight.w600))
            else if(complete) Text(context.tr('Cierre confirmado. Tus videos se conservan.','Closure confirmed. Your videos are retained.'))
            else if(!busy) Text(context.tr('Continúa desde el mismo punto.','Continue from the same position.')),
            if(plan.isNotEmpty && output==null) ...[
              LinearProgressIndicator(value:count/(plan.length+1)),
              Text('$count/${plan.length} · $label · ${closingConfirmed? context.tr("Cierre verificado","Closure verified"):context.tr("Video","Video")}'),
            ],
            if(busy) LinearProgressIndicator(value:progress),
            if(error!=null) Padding(padding:const EdgeInsets.only(top:6),child:Text(error!,textAlign:TextAlign.center)),
            const SizedBox(height:8),
            if(output!=null && readyToUse) FilledButton(onPressed:(){
              final file=output!;output=null;Navigator.pop(context,[file]);
            },child:Text(context.tr('Usar vista','Use view')))
            else if(recording) FilledButton(onPressed:()=>stop(interruptedCapture:true),child:Text(context.tr('Detener y guardar video','Stop and save video')))
            else if(!busy && pendingVideo!=null) FilledButton(onPressed:retryExtract,child:Text(context.tr('Reintentar extracción','Retry extraction')))
            else if(!busy && closingPhoto!=null) FilledButton(onPressed:compareClosure,child:Text(closureInconclusive?context.tr('Comparar cierre','Compare closure'):context.tr('Repetir cierre','Retake closure')))
            else if(!busy && complete && output==null) FilledButton(onPressed:retryCompose,child:Text(context.tr('Reintentar unión','Retry joining')))
            else if(!busy && output==null && !complete) FilledButton(
              onPressed:failed||c==null||pose==null||(plan.isEmpty&&!startReady)?null:start,
              child:Text(plan.isEmpty?context.tr('Iniciar video','Start video'):context.tr('Continuar video','Continue video'))),
            if(!busy && pendingVideo!=null)
              TextButton(onPressed:(){setState(() {pendingVideo=null;track=null;error=context.tr('Segmento conservado. Continúa desde la última zona válida.','Segment retained. Continue from the last valid area.');});},
                child:Text(context.tr('Conservar video y repetir segmento','Keep video and retry segment'))),
            if(!busy&&!recording&&plan.isNotEmpty) TextButton(onPressed:reset,child:Text(context.tr('Reiniciar captura','Restart capture'))),
          ])),
        ])),
      ),
    );
  }
}
