(() => {
  'use strict';
  const UI=window.PGRUI;
  // 查词（英文、日文）2026-12-27 起暂时关掉。改成 true 就恢复，读者原来的开关设置还留着。
  const lookup=false;
  const fonts=[['serif','宋体 / 衬线'],['sans','黑体 / 无衬线'],['system','系统']];
  const layouts=[['auto','自动'],['side','左右并排'],['stack','上下排列']];
  const spacing=[[1.45,'紧凑'],[1.7,'标准'],[2,'宽松']];
  function node(tag,cls,text){
    const e=document.createElement(tag);e.className=cls;e.textContent=text??'';return e;
  }
  function section(form,id,title){
    const group=node('fieldset','pr-section');group.dataset.group=id;
    group.append(node('legend','pr-legend',title));form.append(group);return group;
  }
  function row(group,title){
    const wrap=node('div','pr-row');wrap.append(node('span','pr-label',title));
    const controls=node('div','pr-controls');wrap.append(controls);group.append(wrap);
    return {wrap,controls};
  }
  function setOpen(dialog,open){
    if(dialog.classList.contains('pgr-reading-settings')===open &&
       document.body.classList.contains('pgr-reading-settings-open')===open)return;
    const apply=()=>{
      dialog.classList.toggle('pgr-reading-settings',open);
      document.body.classList.toggle('pgr-reading-settings-open',open);
    };
    if(window.PGRReadingLayout)PGRReadingLayout.preserve(apply);else apply();
  }
  // This compact editor shares the drawer's values and update path. Its controls
  // stay mounted while the text underneath is being adjusted.
  function quick(panel,s,update){
    const sizes=node('div','pr-quick-size'),number=node('output','pr-quick-value');
    number.setAttribute('aria-label','当前字号');
    const step=(name,icon,delta)=>UI.iconButton(icon,name,()=>{
      update({size:Math.min(30,Math.max(14,Number(s.size)+delta))});sync();
    },{variant:'outline',size:'icon-sm',cls:'pr-step'});
    const minus=step('缩小字号','minus',-1),plus=step('放大字号','plus',1);
    sizes.append(node('span','pr-label','字号'),minus,number,plus);
    panel.append(sizes);
    const buttons=[];
    function choices(key,label,items){
      const group=node('div','pr-quick-options');
      group.setAttribute('role','group');group.setAttribute('aria-label',label);
      group.append(node('span','pr-label',label));
      for(const [value,name] of items){
        const item=UI.button(name.split(' / ')[0],()=>{update({[key]:value});sync();},
          {variant:'outline',size:'sm',label:name});
        buttons.push([item,key,value]);group.append(item);
      }
      panel.append(group);
    }
    choices('leading','行间距',spacing);
    choices('font','字体',fonts);
    function sync(){
      number.textContent=s.size+' px';minus.disabled=s.size<=14;plus.disabled=s.size>=30;
      for(const [button,key,value] of buttons)UI.setPressed(button,s[key]===value);
    }
    sync();
  }
  function open(body,adapter){
    const s=adapter.values,lang=adapter.languages,form=node('div','pr-form');
    // Each control specifies which preferences can affect its presentation.
    // A drag should not re-render the language menus, switches or other sliders.
    const displays=[];
    function watch(keys,paint){displays.push({keys,paint});}
    function sync(changes){
      for(const {keys,paint} of displays){
        if(!changes||keys.some(key=>Object.hasOwn(changes,key)))paint();
      }
    }
    function save(changes,commit=true){
      adapter.update(changes,commit);
      sync(changes);
    }
    function choices(group,title,key,items,get,set,kind,disabled){
      const field=row(group,title),buttons=[];
      const list=node('div','pr-options'+(kind==='font'?' pr-fonts':''));
      list.setAttribute('role','group');list.setAttribute('aria-label',title);
      for(const [value,name] of items){
        const b=UI.button(name,()=>set(value),{variant:'outline',size:'sm',cls:'pr-option',wrap:!!kind});
        if(kind){
          b.classList.add('pr-'+kind);b.dataset[kind]=value;
          b.replaceChildren(node('span','pr-sample','永 Aa'),node('span','pr-name',name));
          b.firstChild.setAttribute('aria-hidden','true');
        }
        list.append(b);buttons.push([b,value]);
      }
      field.controls.append(list);
      watch([key],()=>{
        const selected=get();
        for(const [b,value] of buttons){
          UI.setPressed(b,value===selected);
          b.disabled=!!disabled?.(value);
        }
      });
      return field;
    }
    function selectLanguage(group,title,key){
      const field=row(group,title);
      const select=UI.select(lang,s[key],value=>{
        if(key==='lang' && value===s.second)save({lang:value,second:s.lang});
        else save({[key]:value});
      },{label:title,size:'sm',cls:'pr-select'});
      field.controls.append(select);
      watch(['lang','second'],()=>{
        if(select.value!==s[key])select.value=s[key];
        if(key==='second'){
          field.wrap.hidden=!s.second;
          for(const opt of select.options){
            const disabled=opt.value===s.lang;
            if(opt.disabled!==disabled)opt.disabled=disabled;
          }
        }
      });
      return field;
    }
    // A switch row: the words on the left, the switch on the right; a click anywhere on the row toggles it.
    function check(group,title,key){
      const label=node('div','pr-check');
      const input=UI.switchControl(!!s[key],value=>save({[key]:value}),{label:title,cls:'pr-checkbox'});
      label.addEventListener('click',e=>{if(!input.contains(e.target))input.click();});
      label.append(node('span','pr-label',title),input);group.append(label);
      watch([key],()=>{if(input.checked!==!!s[key])input.checked=!!s[key];});
      return label;
    }
    function numeric(group,title,key,min,max,step,unit,stepped=false){
      const field=row(group,title);
      const constrain=n=>Math.max(min,Math.min(max,min+Math.round((n-min)/step)*step));
      const num=UI.input({type:'number',min,max,step,label:title+'数值',cls:'pr-number'});
      const range=UI.slider(min,max,step,s[key],
        value=>save({[key]:value},false),
        value=>save({[key]:value}),{label:title,cls:'pr-range'});
      function applyNumber(){
        if(Number.isFinite(num.valueAsNumber))save({[key]:constrain(num.valueAsNumber)});
        else num.value=String(s[key]);
      }
      num.onchange=applyNumber;
      num.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyNumber();num.select();}};
      const tools=node('div','pr-stepper');tools.setAttribute('role','group');tools.setAttribute('aria-label',title+'调整');
      let minus,plus;
      if(stepped){
        minus=UI.iconButton('minus','缩小'+title,()=>save({[key]:constrain(s[key]-step)}),{variant:'outline',size:'icon-sm',cls:'pr-step'});
        plus=UI.iconButton('plus','放大'+title,()=>save({[key]:constrain(s[key]+step)}),{variant:'outline',size:'icon-sm',cls:'pr-step'});
        tools.append(minus,num,plus);
      }else tools.append(num);
      tools.append(node('span','pr-unit',unit));
      field.controls.append(range,tools);
      watch([key],()=>{
        if(range.valueAsNumber!==s[key])range.value=s[key];
        if(num.valueAsNumber!==s[key])num.value=s[key];
        if(stepped){minus.disabled=s[key]<=min;plus.disabled=s[key]>=max;}
      });
      return field;
    }
    if(adapter.returnToDirectory)form.append(UI.button('返回目录',adapter.returnToDirectory,{variant:'ghost',size:'sm',icon:'chevron-left',cls:'pr-action pr-back'}));
    if(adapter.designPicker){
      const design=section(form,'design','界面方案');
      const picker=adapter.designPicker(value=>save({design:value}),true);
      design.append(picker.group);
      watch(['design'],()=>picker.select(s.design));
      check(design,'深色模式','dark');
    }
    const language=section(form,'language','语言');
    choices(language,'阅读方式','second',[['mono','单语'],['dual','双语对照']],()=>s.second?'dual':'mono',
      mode=>save({second:mode==='dual'?(s.second||lang.find(([code])=>code!==s.lang)?.[0]||''):''}),
      null,mode=>mode==='dual'&&lang.length<2);
    selectLanguage(language,'主要语言','lang');
    const second=selectLanguage(language,'对照语言','second');
    const swap=UI.button('交换语言',()=>save({lang:s.second,second:s.lang}),{variant:'outline',size:'sm',icon:'arrow-left-right',cls:'pr-action'});
    swap.setAttribute('aria-label','交换主要语言与对照语言');second.controls.append(swap);
    const arrangement=choices(language,'对照排列','layout',layouts,()=>s.layout,v=>save({layout:v}));
    const translation=check(language,'始终显示对照语言','showTranslation');
    watch(['second'],()=>{arrangement.wrap.hidden=translation.hidden=!s.second;});

    const appearance=section(form,'appearance','外观');
    if(!adapter.designPicker)check(appearance,'深色模式','dark');
    choices(appearance,'正文字体','font',fonts,()=>s.font,v=>save({font:v}),'font');
    check(appearance,'始终显示行号','showLineNumbers');
    check(appearance,'逐句模式显示行号','showStepLineNumbers');
    check(appearance,'人物头像','speakerAvatars');

    const typography=section(form,'typography','排版');
    numeric(typography,'字号','size',14,30,1,'px',true);
    choices(typography,'行间距','leading',spacing,()=>Number(s.leading),v=>save({leading:v}));
    numeric(typography,'正文宽度','width',550,1600,10,'px');
    const split=numeric(typography,'左栏比例','split',24,70,1,'%');
    watch(['second','layout'],()=>{split.wrap.hidden=!s.second || s.layout==='stack';});
    typography.append(UI.button('恢复默认排版',()=>{
      const keys=['font','size','leading','width','split','layout'];
      save(Object.fromEntries(keys.map(key=>[key,adapter.defaults[key]])));
    },{variant:'outline',size:'sm',icon:'rotate-ccw',cls:'pr-action'}));
    const controls=section(form,'controls','操作');
    if(adapter.commanderRoute){
      choices(controls,'指挥官性别','commanderGender',[['male','男'],['female','女']],
        ()=>s.commanderGender==='female'?'female':'male',v=>save({commanderGender:v}));
    }
    if(lookup)check(controls,window.ReaderJapanese?'点击英文或日文查词':'点击英文查词','lookup');
    check(controls,'图文与剧场中滚轮逐句前进','wheel');
    check(controls,'逐句剧场点空白画面继续','tapScene');
    controls.append(node('p','pr-help','/ 搜索　 ? 阅读设置　 Esc 关闭。剧场可用左右键翻句、上下键选回应、Enter 确认。'));
    const links=node('nav','pr-jumps');links.setAttribute('aria-label','阅读设置分区');
    for(const group of form.querySelectorAll('.pr-section')){
      const title=group.querySelector('legend').textContent;
      group.id='pr-'+group.dataset.group;
      group.tabIndex=-1;
      const link=UI.button(group.dataset.group==='design'?'界面':title,()=>{
        group.focus({preventScroll:true});
        group.scrollIntoView({block:'start',behavior:'instant'});
      },{variant:'ghost',size:'sm',cls:'pr-jump',label:'跳到'+title});
      link.setAttribute('aria-controls',group.id);links.append(link);
    }
    sync();body.append(links,form);setOpen(body.closest('#dialog,dialog'),true);
  }
  window.PGRReadingSettings={open,setOpen,quick,lookup};
})();
