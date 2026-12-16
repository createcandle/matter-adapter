(function() {
	class MatterAdapter extends window.Extension {
	    constructor() {
	      	super('matter-adapter');
      		
            this.debug = false; // if enabled, show more output in the console
            //this.stop_regenerating = false;
			
            this.id = 'matter-adapter';
            
			//console.log("Adding matter-adapter addon to main menu");
			this.addMenuEntry('Matter');

            this.kiosk = false;
            if(document.getElementById('virtualKeyboardChromeExtension') != null){
                document.body.classList.add('kiosk');
                this.kiosk = true;
            }

            this.just_started = true;
        
            this.busy_discovering = false;
            this.discovered = null;
            this.nodez = null;
            
            this.current_tab = 'overview';

            this.all_things = {};
            this.title_lookup_table = {};
            this.nodez = {};
            this.initial_nodez_count = 0;
            this.updating_firmware = false;
            
            
            this.busy_pairing = false;
            this.onboarding_complete = false;
            this.force_onboarding = false;
            this.previous_actual_interfaces = null;
            this.matter_network_interface_found = false;
            this.should_set_selected_privacy_network = true;
			//this.busy_polling = false;
            this.busy_polling_counter = 0;
			this.total_busy_polling_counter = 0;
            this.device_to_pair = null;
            this.pairing_code = "";
			this.old_pairing_codes_count = 0;
            
            this.hotspot_addon_installed = false;
            this.use_hotspot = false;
            this.wifi_credentials_available = false;
			this.wifi_restore_timestamp = 0;
            this.busy_entering_wifi_credentials = false;
            
            this.uuid == null; // used with qr scanner
            
            this.retried_init = false;
			this.no_devices_hint_el_removed = false;

            this.matter_client_connected_count = 0; // hide the starting hint if the client has been connected for a few polls
			
			this.scan_window = null;
			this.matter_qr_scanner_url = null;
			this.barcode_detector_supported = false;

            this.start_thread_radio_wizard_button_el = null;
			this.started_thread_radio_wizard = false;

            this.eid_cache = {};
            this.thread_diagnostics = {};
            this.general_diagnostics = {};
            //this.previous_thread_diagnostics = '{}';

            this.available_interfaces = [];
            this.reconnected_devices = {};

            this.my_rloc16 = null;
            this.my_extaddr = null;
			
			if (window.location.protocol.startsWith('https') && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && 'BarcodeDetector' in window) {
			
				BarcodeDetector.getSupportedFormats()
				.then((formats) => {
					//console.log("supported formats: ", formats);
					if(formats.includes('qr_code')){
						this.barcode_detector_supported = true;
						//console.log('BarcodeDetector is supported');
					}
				})
				.catch((err) => {
					//console.error("BarcodeDetector is not supported");
				})
			}
            
			this.second_page_el = null;
            window.matter_adapter_poll_interval = null;
            // We'll try and get this data from the addon backend
            //this.items = [];
            
			//console.log("QrScanner: ", QrScanner);
			
			document.body.classList.add(location.protocol.replace(':',''));
			
            this.is_narrow = window.matchMedia("only screen and (max-width: 760px)").matches;
            this.is_touch = ('ontouchstart' in document.documentElement && navigator.userAgent.match(/Mobi/));
            
            this.is_mobile = false;
            if(this.is_narrow && this.is_touch){
                this.is_mobile = true
            }
            
            // Load the html
            this.content = ''; // The html from the view will be loaded into this variable
			fetch(`/extensions/${this.id}/views/content.html`)
	        .then((res) => res.text())
	        .then((text) => {
	         	this.content = text;
                
                // This is needed because the user might already be on the addon page and click on the menu item again. This helps to reload it.
	  		 	if( document.location.href.endsWith("extensions/matter-adapter") ){
	  		  		this.show();
	  		  	}
	        })
	        .catch((e) => console.error('Failed to fetch content:', e));
            
            
            // This is not needed, but might be interesting to see. It will show you the API that the controller has available. For example, you can get a list of all the things this way.
            //console.log("window API: ", window.API);
            

            // Compensating for allowing the main menu button to almost always be visible and clickable.
            const menu_item_el = document.getElementById('menu-item');
            const add_thing_screen_el = document.getElementById('add-thing-screen');
            if(menu_item_el && add_thing_screen_el){
                menu_item_el.addEventListener('click', () => {
					if(!add_thing_screen_el.classList.contains('hidden')){
						add_thing_screen_el.add('hidden');
					}
                });
            }
	    }






		//
        //  SHOW
        //
        // This is called then the user clicks on the addon in the main menu, or when the page loads and is already on this addon's location.
	    show() {
			//console.log("matter-adapter show called");
            
            try{
				if(window.matter_adapter_poll_interval){
					clearInterval(window.matter_adapter_poll_interval);
					this.total_busy_polling_counter = 0;
				}
                window.matter_adapter_poll_interval = null;
			}
			catch(e){
				//console.log("no interval to clear? ", e);
			} 
            
			//const main_view = document.getElementById('extension-matter-adapter-view');
			
			if(this.content == ''){
                if(this.debug){
					console.log("matter debug: content has not loaded yet");
				}
				return;
			}
			else{
				this.view.innerHTML = this.content;
			}

            this.should_set_selected_privacy_network = true;
			
            try{
                
				this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
				
				
                if(this.is_mobile && this.second_page_el){
                    this.second_page_el.classList.add('extension-matter-adapter-is-mobile');
                }
                
                //this.view.querySelector('#extension-matter-adapter-tab-button-thread').addEventListener('click', () => {});
                
                this.view.querySelector('#extension-matter-adapter-tab-button-map').addEventListener('click', () => {
                    
                    window.API.postJson(
    					`/extensions/${this.id}/api/ajax`,
    					{'action':'get_map'}
                    
    				).then((body) => {
                        if(this.debug){
                            console.warn("matter debug: map: get_map response: ", body);
                        }
                        
                        if(body && typeof body.state == 'boolean' && body.state == true){
                            if(this.debug){
                                console.log("matter debug: get_map response was OK");
                            }
                            this.parse_body(body);
                            //this.generate_map();
                        }
                        else{
                            if(this.debug){
                                console.error("matter debug: get_map failed? (response state was false)");
                            }
                        }
                    
    				}).catch((err) => {
    					if(this.debug){
                            console.error("matter debug: caught error calling get_map: ", err);
                        }
    				});
                    
                    
                });
               


                // Discover button
                // Only visible for developers.
                this.view.querySelector('#extension-matter-adapter-discover-button').addEventListener('click', () => {
                	//console.log("matter-adapter: discover button clicked");
                    document.getElementById('extension-matter-adapter-content-container').classList.add('extension-matter-adapter-busy-discovering');
                    //document.getElementById('extension-matter-adapter-discovered-devices-list').innerHTML = '<div class="extension-matter-adapter-spinner"><div></div><div></div><div></div><div></div></div>';
                    
    				window.API.postJson(
    					`/extensions/${this.id}/api/ajax`,
    					{'action':'discover'}
                    
    				).then((body) => {
                        //console.log("discover response: ", body);
                        if(body.state == true){
                            console.log("matter-adapter: discover response was OK");
                        }
                        else{
                            console.log("matter-adapter: discover failed?");
                        }
                    
    				}).catch((err) => {
    					console.error("matter-adapter: caught error calling discover: ", err);
    				});
            
                });
                
                const check_for_updates_button_el = this.view.querySelector('#extension-matter-adapter-check-for-updates-button');
                if(check_for_updates_button_el){
                    check_for_updates_button_el.addEventListener('click', () => {
                        if(this.debug){
                            console.log("matter debug: check_for_updates button clicked");
                        }
                        this.view.querySelector('#extension-matter-adapter-content-container').classList.add('extension-matter-adapter-busy-checking-for-updates');
                        /*
                        check_for_updates_button_el.classList.add('extension-matter-adapter-hidden');
                        setTimeout(() => {
                            check_for_updates_button_el.classList.remove('extension-matter-adapter-hidden');
                        },1000);
                        */

                        
                        
                        window.API.postJson(
                            `/extensions/${this.id}/api/ajax`,
                            {'action':'check_for_updates'}
                        
                        ).then((body) => {
                            if(this.debug){
                                console.log("matter debug: check_for_updates response: ", body);
                            }
                            if(body.state == true){
                                this.flash_message("Update check started");
                            }
                            else{
                                this.flash_message("Update check was already performed recently");
                            }
                        
                        }).catch((err) => {
                            console.error("matter-adapter: caught error calling check_for_updates: ", err);
                            this.flash_message("Requesting update check failed - connection error?");
                        });
                
                    });
                }
                


                
                // Title easter egg
				const title_el = this.view.querySelector('#extension-matter-adapter-title');
				if(!title_el){
					if(this.debug){
						console.error("matter adapter: no title el found content not loaded!");
					}
					return
				}
				
                title_el.addEventListener('click', () => {
					if(this.view.classList.contains('extension-matter-adapter-title-easter-egg')){
                        this.force_onboarding = false;
						this.view.classList.remove('extension-matter-adapter-title-easter-egg');
                        this.view.classList.remove('extension-matter-adapter-busy-onboarding');
                        if(document.body.classList.contains('developer')){
                            this.show_onboarding_step('done');
                        }
					}
                    else{
						this.view.classList.add('extension-matter-adapter-title-easter-egg');
                        if(document.body.classList.contains('developer')){
                            this.force_onboarding = true;
                            this.view.classList.add('extension-matter-adapter-busy-onboarding');
                            this.show_onboarding_step('start');
                        }
					}
                });
				
				
                // TABS

                var all_tabs = this.view.querySelectorAll('.extension-matter-adapter-tab');
                var all_tab_buttons = this.view.querySelectorAll('.extension-matter-adapter-main-tab-button');

                for(var i=0; i< all_tab_buttons.length;i++){
                    all_tab_buttons[i].addEventListener('click', () => {
                        //console.log("tab button clicked", event);
                        var desired_tab = event.target.innerText.toLowerCase();

                        if(desired_tab == '?'){desired_tab = 'tutorial';}

                        this.current_tab = desired_tab;

                        if(this.debug){
                            console.log("matter debug: desired tab: ", desired_tab);
                        }

                        for(var j=0; j<all_tabs.length;j++){
                            all_tabs[j].classList.add('extension-matter-adapter-hidden');
                            all_tab_buttons[j].classList.remove('extension-matter-adapter-tab-selected');
                        }
                        this.view.querySelector('#extension-matter-adapter-tab-button-' + desired_tab).classList.add('extension-matter-adapter-tab-selected'); // show tab
                        this.view.querySelector('#extension-matter-adapter-tab-' + desired_tab).classList.remove('extension-matter-adapter-hidden'); // show tab
                    });
                };

                this.current_tab = 'overview';


                // Thread tab

                this.view.querySelector('#extension-matter-adapter-get-thread-network-code-button').addEventListener('click', () => {
                    window.API.postJson(
						`/extensions/${this.id}/api/ajax`,
						{'action':'get_thread_network_code'}
					).then((body) => { 
						if(this.debug){
                            console.log("matter debug: get_thread_network_code response: ", body);
                        }
                        if(typeof body.state == 'boolean'){
                            const network_code_display_el = this.view.querySelector('#extension-matter-adapter-thread-network-code');
                            if(network_code_display_el){
                                if(body.state == true && typeof body.thread_network_code == 'string'){
                                    if(this.debug){
                                        console.log('matter adapter debug: get_thread_network_code response: state was good');
                                    }
                                    this.view.querySelector('#extension-matter-adapter-thread-network-code-container').classList.remove('extension-matter-adapter-hidden');
                                    network_code_display_el.textContent = body.thread_network_code;
                                }
                                else{
                                    if(this.debug){
                                        console.error('matter adapter debug: error, get_thread_network_code failed. body.state: ', body.state);
                                    }
                                    network_code_display_el.textContent = ''
                                    this.flash_message("Could not get the Thread network code");
                                }
                            }
                        }
                        
					}).catch((err) => {
						if(this.debug){
							console.error("matter-adapter debug: caught error calling get_thread_network_code: ", err);
						}
                        this.flash_message("Connection error while trying to get the Thread network code");
					});
                });


                const copy_thread_network_code_button_el = this.view.querySelector('#extension-matter-adapter-copy-thread-network-code-to-clipboard-button');
                if(copy_thread_network_code_button_el){
                    copy_thread_network_code_button_el.addEventListener('click', () => {
                        const current_code = this.view.querySelector('#extension-matter-adapter-thread-network-code').textContent;
                        if(typeof current_code == 'string' && current_code.length > 40){
                            try{
                                const clipboardItem = new ClipboardItem({'text/plain': new Blob([current_code], { type: 'text/plain' }) });
                                navigator.clipboard.write([clipboardItem]);
                                this.flash_message("Copied to clipboard");
                            }
                            catch(err){
                                console.error("caught error copying to clipboard: ", err);
                                this.flash_message("Error, failed to copy to clipboard");
                            }
                        }
                    });
                }


                

                const show_enter_thread_network_code_button_el = this.view.querySelector('#extension-matter-adapter-enter-thread-network-code-button');
                if(show_enter_thread_network_code_button_el){
                    show_enter_thread_network_code_button_el.addEventListener('click', () => {
                        show_enter_thread_network_code_button_el.classList.add('extension-matter-adapter-hidden');
                        this.view.querySelector('#extension-matter-adapter-enter-thread-network-code-container').classList.remove('extension-matter-adapter-hidden');
                    });
                }
                
                const save_thread_network_code_button_el = this.view.querySelector('#extension-matter-adapter-save-thread-network-code-button');
                if(save_thread_network_code_button_el){
                    save_thread_network_code_button_el.addEventListener('click', () => {

                        let new_thread_network_code = this.view.querySelector('#extension-matter-adapter-thread-network-code-input').value;
                        if(new_thread_network_code.length > 40){
                            save_thread_network_code_button_el.classList.add('extension-matter-adapter-hidden');

                            window.API.postJson(
                                `/extensions/${this.id}/api/ajax`,
                                {'action':'save_thread_network_code','code':new_thread_network_code}
                            ).then((body) => { 
                                if(this.debug){
                                    console.log("matter debug: save_thread_network_code response: ", body);
                                }
                                if(typeof body.state == 'boolean'){
                                    if(body.state == true){
                                        if(this.debug){
                                            console.log('matter adapter debug: get_thread_network_code response: state was good');
                                        }
                                        this.flash_message("Thread code was saved");

                                        const import_thread_dataset_hint_el = this.view.querySelector('#extension-matter-adapter-import-thread-dataset-hint');
                                        if(import_thread_dataset_hint_el){
                                            import_thread_dataset_hint_el.classList.add('extension-matter-adapter-hidden');
                                        }
                                    }
                                    else{
                                        if(this.debug){
                                            console.error('matter adapter debug: error, save_thread_network_code failed');
                                        }
                                        this.flash_message("Error, could not save the Thread network code");
                                    }
                                }
                                setTimeout(() => {
                                    save_thread_network_code_button_el.classList.remove('extension-matter-adapter-hidden');
                                },4000);
                                
                            }).catch((err) => {
                                if(this.debug){
                                    console.error("matter-adapter debug: caught error calling save_thread_network_code: ", err);
                                }
                                this.flash_message("Connection error while trying to save the Thread network code");
                                save_thread_network_code_button_el.classList.remove('extension-matter-adapter-hidden');
                            });

                        }
                        else{
                            this.flash_message("Invalid Thread network code (not long enough)");
                        }
                        
                    });
                }



                // ONBOARDING

                
                const onboarding_step1_button_el = this.view.querySelector('#extension-matter-adapter-onboarding-step1-tab');
                if(onboarding_step1_button_el){
                    
                    onboarding_step1_button_el.addEventListener('click', () => {
                        this.show_onboarding_step('start');
                    });
                    this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').addEventListener('click', () => {
                        this.show_onboarding_step('enter_thread_network_code');
                    });
                    this.view.querySelector('#extension-matter-adapter-onboarding-step2-tab').addEventListener('click', () => {
                        this.show_onboarding_step('set_vendor_id');
                    });
                    this.view.querySelector('#extension-matter-adapter-onboarding-step3-tab').addEventListener('click', () => {
                        this.show_onboarding_step('privacy');
                    });
                }

                
                const skip_connect_radio_button_el = this.view.querySelector('#extension-matter-adapter-onboarding-skip-find-radio-button');
                if(skip_connect_radio_button_el){
                    skip_connect_radio_button_el.addEventListener('click', () => {
                        this.show_onboarding_step('set_vendor_id');
                    });
                }

                const show_find_radio_button_el = this.view.querySelector('#extension-matter-adapter-onboarding-show-find-radio-button');
                if(show_find_radio_button_el){
                    show_find_radio_button_el.addEventListener('click', () => {
                        this.thread_network_choice_made = false;
                        this.show_onboarding_step('find_radio');
                        const find_radio_el = this.view.querySelector('#extension-matter-adapter-find-thread-radio-container');
                        if(find_radio_el){
                            find_radio_el.classList.remove('extension-matter-adapter-hidden'); // allready handled by show_onboarding_step
                            find_radio_el.scrollIntoView({'behavior':'smooth','block':'center'});
                            this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.remove('extension-matter-adapter-hidden');
                        }
                    });
                }



                const onboarding_save_thread_network_code_button_el = this.view.querySelector('#extension-matter-adapter-onboarding-save-thread-network-code-button');
                if(onboarding_save_thread_network_code_button_el){
                    onboarding_save_thread_network_code_button_el.addEventListener('click', () => {

                        let new_thread_network_code = this.view.querySelector('#extension-matter-adapter-onboarding-thread-network-code-input').value;
                        if(new_thread_network_code.length > 40){
                            onboarding_save_thread_network_code_button_el.classList.add('extension-matter-adapter-faded');

                            window.API.postJson(
                                `/extensions/${this.id}/api/ajax`,
                                {'action':'save_thread_network_code','code':new_thread_network_code}
                            ).then((body) => { 
                                if(this.debug){
                                    console.log("matter debug: onboarding: save_thread_network_code response: ", body);
                                }
                                if(typeof body.state == 'boolean'){
                                    if(body.state == true){
                                        if(this.debug){
                                            console.log('matter adapter debug: save_thread_network_code response: state was good');
                                        }
                                        this.flash_message("Thread code was saved");

                                        this.show_onboarding_step('set_vendor_id');

                                    }
                                    else{
                                        if(this.debug){
                                            console.error('matter adapter debug: error, save_thread_network_code failed');
                                        }
                                        this.flash_message("Error, could not save the Thread network code");
                                    }
                                }
                                setTimeout(() => {
                                    save_thread_network_code_button_el.classList.remove('extension-matter-adapter-faded');
                                },4000);
                                
                            }).catch((err) => {
                                if(this.debug){
                                    console.error("matter-adapter debug: caught error calling save_thread_network_code: ", err);
                                }
                                this.flash_message("Connection error while trying to save the Thread network code");
                                save_thread_network_code_button_el.classList.remove('extension-matter-adapter-faded');
                            });

                        }
                        else{
                            this.flash_message("Invalid Thread network code (not long enough)");
                        }
                        
                    });
                }


                // Save onboarding Vendor ID
                const onboarding_vendor_id_save_button_el = this.view.querySelector('#extension-matter-adapter-onboarding-vendor-id-save-button');
                if(onboarding_vendor_id_save_button_el){
                    onboarding_vendor_id_save_button_el.addEventListener('click', () => {

                        let new_vendor_id = this.view.querySelector('#extension-matter-adapter-onboarding-vendor-id-input').value;
                        new_vendor_id = new_vendor_id.toUpperCase();
                        if(new_vendor_id.length == 4){
                            onboarding_vendor_id_save_button_el.classList.add('extension-matter-adapter-faded');

                            window.API.postJson(
                                `/extensions/${this.id}/api/ajax`,
                                {'action':'save_vendor_id','vendor_id':new_vendor_id}
                            ).then((body) => { 
                                if(this.debug){
                                    console.log("matter debug: onboarding: save_vendor_id response: ", body);
                                }
                                if(typeof body.state == 'boolean'){
                                    if(body.state == true){
                                        if(this.debug){
                                            console.log('matter adapter debug: save_vendor_id response: state was good');
                                        }
                                        this.flash_message("Vendor ID was saved");
                                        this.show_onboarding_step('privacy');
                                    }
                                    else{
                                        if(this.debug){
                                            console.error('matter adapter debug: error, save_vendor_id failed');
                                        }
                                        this.flash_message("Error, could not save the Vendor ID");
                                    }
                                }
                                setTimeout(() => {
                                    onboarding_vendor_id_save_button_el.classList.remove('extension-matter-adapter-faded');
                                },4000);
                                
                            }).catch((err) => {
                                if(this.debug){
                                    console.error("matter-adapter debug: caught error calling save_vendor_id: ", err);
                                }
                                this.flash_message("Connection error while trying to save the Vendor ID");
                                onboarding_vendor_id_save_button_el.classList.remove('extension-matter-adapter-faded');
                            });

                        }
                        else{
                            this.flash_message("Invalid Vendor ID length (should be 4 characters)");
                        }
                        
                    });
                }
                


                // Save onboarding Matter network interface
                const onboarding_network_interface_save_button_el = this.view.querySelector('#extension-matter-adapter-onboarding-save-network-button');
                if(onboarding_network_interface_save_button_el){
                    onboarding_network_interface_save_button_el.addEventListener('click', () => {

                        let new_matter_network_interface_selected_el = this.view.querySelector('input[name="extension-matter-adapter-onboarding-network-radio-buttons"]:checked');
                        if(new_matter_network_interface_selected_el){
                            let new_matter_network_interface = new_matter_network_interface_selected_el.value;
                            if(this.debug){
                                console.log("matter debug:  new_matter_network_interface: ", new_matter_network_interface);
                            }
                            if(new_matter_network_interface){
                                onboarding_network_interface_save_button_el.classList.add('extension-matter-adapter-faded');

                                let actual_matter_network_interface = null;
                                if(new_matter_network_interface == 'Advanced'){
                                    actual_matter_network_interface = this.view.querySelector('#extension-matter-adapter-onboarding-network-item-advanced-select').value;
                                }
                                window.API.postJson(
                                    `/extensions/${this.id}/api/ajax`,
                                    {'action':'save_matter_network_interface','matter_network_interface':new_matter_network_interface,'actual_matter_network_interface':actual_matter_network_interface}
                                ).then((body) => { 
                                    if(this.debug){
                                        console.log("matter debug: onboarding: save_matter_network_interface response: ", body);
                                    }
                                    if(typeof body.state == 'boolean'){
                                        if(body.state == true){
                                            if(this.debug){
                                                console.log('matter adapter debug: save_matter_network_interface response: state was good');
                                            }
                                            this.flash_message("Matter network interface preference was saved");
                                            
                                            if(typeof body.onboarding_complete == 'boolean' && body.onboarding_complete == true){
                                                this.show_onboarding_step('done');
                                            }
                                            else{
                                                console.error("somehow onboarding is not yet complete");
                                                this.flash_message('Please complete all Matter setup steps');
                                            }
                                        }
                                        else{
                                            if(this.debug){
                                                console.error('matter adapter debug: error, save_matter_network_interface failed');
                                            }
                                            this.flash_message("Error, could not save the Matter network interface preference");
                                        }
                                    }
                                    setTimeout(() => {
                                        onboarding_network_interface_save_button_el.classList.remove('extension-matter-adapter-faded');
                                    },4000);
                                    
                                }).catch((err) => {
                                    if(this.debug){
                                        console.error("matter-adapter debug: caught error calling save_matter_network_interface: ", err);
                                    }
                                    this.flash_message("Connection error while trying to save the Matter network interface preference");
                                    onboarding_network_interface_save_button_el.classList.remove('extension-matter-adapter-faded');
                                });
                            }
                            else{
                                this.flash_message("Invalid Vendor ID length (should be 4 characters)");
                            }
                        }
                        else{
                            if(this.debug){
                                console.error("matter debug:  could not find checked onboarding network radio button");
                            }
                            onboarding_network_interface_save_button_el.classList.remove('extension-matter-adapter-faded');
                        }
                    });
                }


                const restart_setup_button_el = this.view.querySelector('#extension-matter-adapter-restart-setup-button');
                if(restart_setup_button_el){
                    restart_setup_button_el.addEventListener('click', () => {
                        this.force_onboarding = true;
                        this.view.classList.add('extension-matter-adapter-busy-onboarding');
                        this.show_onboarding_step('start');
                        this.view.querySelector('#extension-matter-adapter-tab-button-overview').click();
                    });
                }
                


                /*
                const onboarding_advanced_network_select_el = this.view.querySelector('#extension-matter-adapter-onboarding-network-item-advanced-select');
                if(onboarding_advanced_network_select_el){
                    onboarding_advanced_network_select_el.addEventListener('change', () => {
                        let actual_network_interface = onboarding_advanced_network_select_el.value;
                        if(this.debug){
                            console.log("advanced network option changed to: ", actual_network_interface);
                        }

                        window.API.postJson(
                            `/extensions/${this.id}/api/ajax`,
                            {'action':'set_actual_network_interface','actual_network_interface':actual_network_interface}
                        ).then((body) => { 
                            if(this.debug){
                                console.log("matter debug: set_actual_network_interface response: ", body);
                            }
                            if(typeof body.state == 'boolean'){
                                if(body.state == true){
                                    if(this.debug){
                                        console.log('matter adapter debug: set_actual_network_interface response: state was good');
                                    }
                                    this.flash_message(actual_network_interface + " network preference saved");
                                }
                                else{
                                    if(this.debug){
                                        console.error('matter adapter debug: error, set_actual_network_interface failed');
                                    }
                                    this.flash_message("Failed to save network selection");
                                }
                            }
                        }).catch((err) => {
                            if(this.debug){
                                console.error("matter-adapter debug: caught error calling set_actual_network_interface: ", err);
                            }
                            this.flash_message("Connection error, please try again");
                        });
                    });
                }
                */

                
                const join_thread_network_shortcut_button_el = this.view.querySelector('#extension-matter-adapter-join-existing-network-button');
                if(join_thread_network_shortcut_button_el){
                    join_thread_network_shortcut_button_el.addEventListener('click', () => {
                        this.thread_network_choice_made = true;
                        //this.view.querySelector('#extension-matter-adapter-tab-button-thread').click();
                        show_enter_thread_network_code_button_el.classList.add('extension-matter-adapter-hidden');
                        const input_container_el = this.view.querySelector('#extension-matter-adapter-onboarding-enter-thread-network-code-container');
                        if(input_container_el){
                            input_container_el.classList.remove('extension-matter-adapter-hidden');
                            setTimeout(() => {
                                input_container_el.scrollIntoView({'block':'center','behavior':'smooth'})
                            },100);
                            this.view.querySelector('#extension-matter-adapter-import-thread-dataset-hint').classList.add('extension-matter-adapter-hidden');
                        }
                    });
                }

                // New thread network
                const new_thread_network_shortcut_button_el = this.view.querySelector('#extension-matter-adapter-new-thread-network-button');
                if(new_thread_network_shortcut_button_el){
                    new_thread_network_shortcut_button_el.addEventListener('click', () => {
                        this.thread_network_choice_made = true;
                        new_thread_network_shortcut_button_el.classList.add('extension-matter-adapter-sweep');
                        
                        const request_new_thread_network = () => {
                            window.API.postJson(
                                `/extensions/${this.id}/api/ajax`,
                                {'action':'reset_thread'}
                            ).then((body) => { 
                                if(this.debug){
                                    console.log("matter debug: new_thread_network_shortcut_button: reset_thread response: ", body);
                                }
                                if(typeof body.state == 'boolean'){
                                    if(body.state == true){
                                        if(this.debug){
                                            console.log('matter adapter debug: new_thread_network_shortcut_button: get_thread_network_code response: state was good');
                                        }
                                        this.flash_message("Creating new network...");
                                        const still_starting_el = this.view.querySelector('#extension-matter-adapter-still-starting-hint');
                                        if(still_starting_el){
                                            still_starting_el.classList.remove('extension-matter-adapter-hidden');
                                        }
                                        this.view.querySelector('#extension-matter-adapter-import-thread-dataset-hint').classList.add('extension-matter-adapter-hidden');
                                        // Move the onboarding on to the next step. The new network is created in the background.
                                        if(this.onboarding_complete == false || this.force_onboarding){
                                            this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.add('extension-matter-adapter-onboarding-step-complete');
                                            this.show_onboarding_step('set_vendor_id');
                                        }
                                    }
                                    else{
                                        if(this.debug){
                                            console.error('matter adapter debug: error, save_thread_network_code failed');
                                        }
                                        this.flash_message("Failed to create new Thread network");
                                    }
                                }
                                setTimeout(() => {
                                    new_thread_network_shortcut_button_el.classList.remove('extension-matter-adapter-sweep');
                                },4000);
                                
                            }).catch((err) => {
                                if(this.debug){
                                    console.error("matter-adapter debug: caught error creating new Thread network by calling reset_thread: ", err);
                                }
                                this.flash_message("Connection error, please try again");
                                new_thread_network_shortcut_button_el.classList.remove('extension-matter-adapter-sweep');
                            });
                        }

                        request_new_thread_network();
                    });
                }

                
                const command_input_el = this.view.querySelector('#extension-matter-adapter-thread-command-input');
                if(command_input_el){

                    // https://openthread.io/reference/cli/concepts/netdata.md

                    // https://openthread.google.cn/reference/cli/commands
                    
                    const otbr_commands = [
                            'debug',
                            'state',
                            'state leader',  // can be offline, disabled, detached, child, router, or leader
                            'leaderdata',
                            'leaderweight',
                            'commissioner state',
                            'dataset',
                            'dataset active',
                            'dataset active -x',
                            'dataset meshlocalprefix',
                            'extaddr',
                            'eui64',
                            'ipaddr',
                            'ipmaddr', // multicast addresses
                            'netdata show',
                            'netdata show local',
                            'netstat',
                            '',
                            'admitter state',
                            'admitter enrollers',
                            'bufferinfo',
                            'ba state',
                            'ba sessions',
                            'batracker agents',
                            'bbr config',
                            'bbr mgmt mlr listener',
                            'br state',
                            'br ifaddrs',
                            'br multiail',
                            'br multiail state',
                            'br nat64prefix',
                            'br nat64prefix local',
                            'br nat64prefixtable',
                            'br omrconfig',
                            'br omrprefix',
                            'br omrprefix favored',
                            'br onlinkprefix',
                            'br pd', // DHCPv6 Prefix Delegation.
                            'br pd state',
                            'br peers',
                            'br prefixtable',
                            'br rdnsstable',
                            'br routers',
                            'channel',
                            'channel manager',
                            'channel monitor',
                            'channel supported',
                            'child list',
                            'child table',
                            'child 1',
                            'childip',
                            'childip max',
                            'coaps',
                            'commissioner id',
                            'commissioner provisioningurl',
                            'commissioner start',
                            'commissioner state',
                            'counters',
                            'counters ip',
                            'csl',
                            'dataset',
                            'dataset active',
                            'dataset active -x',
                            'dataset meshlocalprefix',
                            'dataset pending',
                            'dataset updater',
                            'dataset updater start',
                            'dataset securitypolicy 672 onrc',
                            'dataset mgmtsetcommand active activetimestamp 123 securitypolicy 1 onrc',
                            'dataset help',
                            'discover',
                            'dns browse',
                            'dns config',
                            'dns browse _airplay._tcp.default.service.arpa',
                            'dns resolve example.com 9.9.9.9',
                            'domainname',
                            'dua iid',
                            'eui64',
                            'extaddr',
                            'extpanid',
                            'factoryreset!DANGER! This resets Thread!',
                            'fem',
                            'history ailrouters',
                            'history dhcp6pd',
                            'history dnssrpaddr',
                            'history ipaddr',
                            'history ipmaddr',
                            'history neighbor',
                            'history netinfo',
                            'history omrprefix',
                            'history onlinkprefix',
                            'history prefix',
                            'history query netinfo',
                            'history route',
                            'history router',
                            'history rx',
                            'history tx',
                            'history rxtx',
                            'ifconfig',
                            'ifconfig up',
                            'instanceid',
                            'ipaddr',
                            'ipaddr rloc',
                            'ipaddr mleid',
                            'ipaddr linklocal',
                            'ipaddr add 2001::dead:beef:cafe',
                            'ipaddr del 2001::dead:beef:cafe',
                            'ipmaddr', // Multicast
                            'ipmaddr llatn',
                            'joiner id',
                            'joiner state',
                            'joiner help',
                            'joiner discerner',
                            'joinerport',
                            'keysequence counter',
                            'keysequence guardtime',
                            'leaderdata',
                            'leaderweight',
                            'leaderweight 64',
                            'leaderweight 255',
                            'linkmetrics',
                            'linkmetricsmgr show',
                            'locate',
                            'log level',
                            'log level 7',
                            'mac altshortaddr',
                            'mac retries direct',
                            'mac retries indirect',
                            'mac send datarequest',
                            'mac send emptydata',
                            'macfilter',
                            'macfilter addr',
                            'macfilter addr allowlist',
                            'macfilter addr denylist',
                            'macfilter rss',
                            'meshdiag childip6',
                            'meshdiag childtable',
                            'meshdiag responsetimeout',
                            'meshdiag routerneighbortable',
                            'meshdiag topology',
                            'multiradio',
                            'multiradio neighbor list',
                            'nat64',
                            'nat64 state',
                            'nat64 cidr',
                            'nat64 mappings',
                            'neighbor table',
                            'neighbor conntime list',
                            'netdata show',
                            'netdata show local',
                            'netdata help',
                            'netstat',
                            'networkdiagnostic',
                            'networkidtimeout',
                            'networkkey',
                            'networkname',
                            'onlinkprefix',
                            'panid',
                            'parent',
                            'partitionid',
                            'platform',
                            'preferrouterid',
                            'prefix',
                            'prefix meshlocal',
                            'promiscuous',
                            'pskc',
                            'radio',
                            'radio stats',
                            'rcp version',
                            'region',
                            'rloc16',
                            'route',
                            'router list',
                            'router table',
                            'routereligible', // Enables or disables the router role.
                            'routerselectionjitter',
                            'routerupgradethreshold',
                            'scan',
                            'scan 26',
                            'scan energy 10',
                            'singleton', // if node is only router on the network
                            'sntp query', // time server
                            'srp client autostart',
                            'srp client host address',
                            'srp client host state',
                            'srp client server address',
                            'srp client service',
                            'srp client state',
                            'srp server',
                            'srp server addrmode',
                            'srp server service',
                            'state',
                            'state leader',  // can be offline, disabled, detached, child, router, or leader
                            'state router',
                            'tcat devid',
                            'thread version',
                            'timeinqueue',
                            'trel',
                            'trel peers',
                            'trel port',
                            'txpower',
                            'vendor model',
                            'vendor name',
                            'vendor swversion',
                            'uptime',
                            'version',
                            'version api',
                            'wakeupchannel'
                            ];
                    // dataset get-active
                    // sudo journalctl -u otbr-agent

                    const thread_command_select_el = this.view.querySelector('#extension-matter-adapter-thread-command-select');
                    for(let ot = 0; ot < otbr_commands.length; ot++){
                        let option_el = document.createElement("option");
                        option_el.textContent = otbr_commands[ot];
                        option_el.value = otbr_commands[ot];
                        thread_command_select_el.appendChild(option_el);
                    }
                    thread_command_select_el.addEventListener('change', () => {
                        command_input_el.value = thread_command_select_el.value;
                    });


                    const send_cli_command = () => {
                        const command = command_input_el.value;
                        if(this.debug){
                            console.log("matter debug: clinked on send OTBR command button.   command: ",  command);
                        }
                        window.API.postJson(
                            `/extensions/${this.id}/api/ajax`,
                            {'action':'run_otbr_command',
                            'command': command}
                        ).then((body) => { 
                            console.warn("\nrun_otbr_command response:\n", body,"\n");
                            if(typeof body['output'] == 'string'){
                                this.view.querySelector('#extension-matter-adapter-thread-command-output').innerHTML = body['output']; //JSON.stringify(body['output']).replaceAll('\n','<br>');
                            }
                        })
                        .catch((err) => {
                            console.error("caught error sending run_otbr_command: ", err);
                        });
                    }

                    command_input_el.addEventListener('keypress', function (e) {
                        if (e.key === 'Enter') {
                            send_cli_command();
                        }
                    });

                    this.view.querySelector('#extension-matter-adapter-thread-command-send-button').addEventListener('click', (event) => {
                        send_cli_command();
                    });
                }
                







                //
                //  CHIP TOOL INPUT
                //

                const chip_command_input_el = this.view.querySelector('#extension-matter-adapter-chip-command-input');
                if(chip_command_input_el){

                    const hex_output_el = this.view.querySelector('#extension-matter-adapter-chip-command-hex-output');
                    const dec_input_el = this.view.querySelector('#extension-matter-adapter-chip-command-dec-input');
                    const hex_input_el = this.view.querySelector('#extension-matter-adapter-chip-command-hex-input');
                    dec_input_el.addEventListener('input', () => {
                        try{
                            if(dec_input_el.value){
                                hex_output_el.textContent = '0x' + parseInt(dec_input_el.value).toString(16);
                            }
                            else{
                                hex_output_el.textContent = '';
                            }
                        }
                        catch(err){
                            console.error("caught error changing dec to hex: ", err);
                        }
                    })

                    hex_input_el.addEventListener('input', () => {
                        try{
                            let hex_input_value = hex_input_el.value;
                            if(hex_input_value != ""){
                                if(!hex_input_value.startsWith('0x')){
                                    hex_input_value = '0x' + hex_input_value;
                                }
                                hex_output_el.textContent = parseInt(hex_input_value, 16);
                            }
                            else{
                                hex_output_el.textContent = '';
                            }
                        }
                        catch(err){
                            console.error("caught error changing hex to dec: ", err);
                        }
                    })



                    // onoff read on-off 0xFFFFFFFF 0xFFFF

                    const chip_commands = [
                            'basicinformation',
                            'any read-by-id 0xFFFFFFFF 0xFFFFFFFF 50 0xFFFF',
                            'tests',
                            'discover',
                            'discover commissionables',
                            'discover commissioners',
                            'pairing',
                            'binding',
                            'onoff',
                            'onoff read',
                            'onoff read on-off',
                            'onoff read on-off 0xFFFFFFFF 0xFFFF',
                            'payload parse-setup-payload MT:6FCJ142C00KA0648G00',
                            'basicinformation read vendor-name <node_id> ',
                            'basicinformation read product-name <node_id>',
                            'basicinformation read software-version <node_id> <endpoint_id>',
                            'doorlock read-by-id 0xFFFFFFFF 1 0xFFFF',
                            'threadnetworkdiagnostics read ext-address 0x11 0x00',
							'networkcommissioning read networks 0x12 0x00',
							'networkcommissioning read max-networks 0x12 0x00',
                            'pairing code 1 MT:8IXS142C00KA0648G00',
							'pairing code-thread 0x12 hex:0e<truncated>f8 2433-073-8328 --bypass-attestation-verifier true',
                            'pairing ble-thread 0x12 hex:<operational_dataset> <pin_code> <discriminator>',
                            'pairing ble-thread 0x12 hex:<operational_dataset> 2433-073-8328 --bypass-attestation-verifier true',
                            'pairing onnetwork <node_id> <pin_code>',
							'pairing unpair 0x12',
                            'pairing ble-thread 1 hex:0eETCETCff8 20202021 3840 --ble-adapter 0',
                            '--ble-adapter 0',
                            'temperaturemeasurement read measured-value <node_id> <endpoint_id> --storage-directory <directory>',
                            'otasoftwareupdaterequestor subscribe-event state-transition 5 10 0x1234567890 0 --timeout 65535',
                            'onoff toggle <node_id> <endpoint_id>',
                            'levelcontrol move-to-level <level> <transition_time> <option_mask> <option_override> <node_id> <endpoint_id>',
                            'accesscontrol write acl <acl_data> <node_id> <endpoint_id>',
                            ];

                            // https://nrfconnectdocs.nordicsemi.com/ncs/3.0.1/matter/chip_tool_guide.html

                    const chip_command_select_el = this.view.querySelector('#extension-matter-adapter-chip-command-select');
                    for(let ot = 0; ot < chip_commands.length; ot++){
                        let option_el = document.createElement("option");
                        option_el.textContent = chip_commands[ot];
                        option_el.value = chip_commands[ot];
                        chip_command_select_el.appendChild(option_el);
                    }
                    chip_command_select_el.addEventListener('change', () => {
                        chip_command_input_el.value = chip_command_select_el.value;
                    });


                    const send_chip_cli_command = () => {
                        const chip_command = chip_command_input_el.value;
                        if(this.debug){
                            console.log("matter debug: clinked on send CHIP Tool command button.   chip_command: ",  chip_command);
                        }

                        chip_output_el.innerHTML = '<div class="extension-matter-adapter-spinner"><div></div><div></div><div></div><div></div></div>';

                        window.API.postJson(
                            `/extensions/${this.id}/api/ajax`,
                            {'action':'run_chip_command',
                            'command': chip_command}
                        ).then((body) => { 
                            console.warn("\nrun_chip_command response:\n", body,"\n");
                            if(typeof body['output'] == 'string'){
                                chip_output_el.innerHTML = body['output']; 
                            }
                        })
                        .catch((err) => {
                            console.error("caught error sending run_chip_command: ", err);
                            chip_output_el.innerHTML = "Caught error: " + err;
                        });
                    }

                    chip_command_input_el.addEventListener('keypress', function (e) {
                        if (e.key === 'Enter') {
                            send_chip_cli_command();
                        }
                    });

                    const chip_output_el = this.view.querySelector('#extension-matter-adapter-chip-command-output');
                    this.view.querySelector('#extension-matter-adapter-chip-command-send-button').addEventListener('click', (event) => {
                        send_chip_cli_command();
                    });
                }





				
                // Commission_with_code
                // Start pairing button press
                this.view.querySelector('#extension-matter-adapter-start-normal-pairing-button').addEventListener('click', () => {
                	if(this.debug){
                        console.log("matter debug: start commission_with_code button clicked. this.busy_pairing: ", this.busy_pairing);
                    }
                    this.start_pairing();
                });
                
                
                // Commission_on_network
                // Start pairing via commission_on_network button press
                this.view.querySelector('#extension-matter-adapter-start-network-pairing-button').addEventListener('click', () => {
                	if(this.debug){
                        console.log("matter debug: Start network pairing button clicked");
                    }
                    const code = this.view.querySelector('#extension-matter-adapter-network-pairing-code-input').value; //this.pairing_code;//document.getElementById('extension-matter-adapter-pairing-code').value;
                    
                    this.view.querySelector('#extension-matter-adapter-pairing-failed-hint').classList.add('extension-matter-adapter-hidden');
                    
                    if(code.length < 4){
                        if(this.debug){
							console.error("matter debug: code was too short");
						}
                        this.flash_message("That code is too short");
                        return;
                    }
                    this.pairing_code = code;
                    if(this.debug){
                        console.log("matter debug: network pairing code: ", code);
                    }
                    //document.getElementById('extension-matter-adapter-start-normal-pairing-button').classList.add('extension-matter-adapter-faded');
                    //document.getElementById('extension-matter-adapter-busy-pairing-indicator').classList.remove('extension-matter-adapter-hidden');
                    
                    this.initial_nodez_count = this.nodez.length;
                    
					// Inform backend
                    //this.busy_pairing = true;
					
					if(!this.second_page_el){
						this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
					}
                    this.view.classList.add('extension-matter-adapter-busy-pairing');
                    
					window.API.postJson(
						`/extensions/${this.id}/api/ajax`,
						{'action':'start_pairing',
                        'pairing_type':'commission_on_network',
                        'code':code}
					).then((body) => { 
						if(this.debug){
                            console.log("matter debug: pair device via commission_on_network response: ", body);
                        }
                        if(typeof body.state != 'undefined'){
                            if(body.state == true){
                                if(this.debug){
                                    console.log('matter adapter debug: start commission on network response: state was good');
                                }
                            }
                            else{
                                if(this.debug){
                                    console.error('matter adapter debug: error, start commission on network failed');
                                }
                                this.flash_message("Error, could not start the pairing process");
                            }
                        }
                        
					}).catch((err) => {
                        //this.busy_pairing = false;
						if(this.debug){
							console.error("matter-adapter debug: error making commission_on_network pairing request: ", err);
						}
                        //document.getElementById('extension-matter-adapter-start-network-pairing-button').classList.remove('extension-matter-adapter-hidden');
					});
                });


                // Reveal wifi change button
    			this.view.querySelector('#extension-matter-adapter-reveal-wifi-setup-button').addEventListener('click', () => {
                    this.busy_entering_wifi_credentials = true;
                    this.view.querySelector('#extension-matter-adapter-current-wifi-ssid-container').classList.add('extension-matter-adapter-hidden');
                    this.view.querySelector('#extension-matter-adapter-provide-wifi-container').classList.remove('extension-matter-adapter-hidden');
    			});
                
				this.view.querySelector('#extension-matter-adapter-pairing-qr-choose-scanner-camera').addEventListener('click', () => {
					//event.preventDefault();
					
					if(this.barcode_detector_supported && window.location.protocol.startsWith('https')){
						this.start_local_qr_scanner();
                        
					}
					else if(typeof this.matter_qr_scanner_url == 'string'){
						if(this.debug){
							console.log("matter debug: opening in new window: event.target: ",  event.target);
							console.log("matter debug: opening in new window: url:", event.target.href);
						}
						this.scan_window = window.open(this.matter_qr_scanner_url,'_blank');
						
						// start polling for data form the opened window
			            if(window.matter_adapter_poll_interval == null){
			                window.matter_adapter_poll_interval = setInterval(() => {
			                    this.pairing_poll();
			                },5000);
			            }
						this.busy_polling_counter = 0;
						this.total_busy_polling_counter = 0;
					}
					
					this.view.querySelector('#extension-matter-adapter-pairing-qr-choose-scanner-area').classList.add('extension-matter-adapter-hidden');
					
				});
				
				
				// Choose to scan with camera
				/*
    			document.getElementById('extension-matter-adapter-pairing-qr-choose-scanner-camera').addEventListener('click', (event) => {
					console.log("clicked on big camera button");
    				document.getElementById('extension-matter-adapter-pairing-qr-choose-scanner-area').classList.add('extension-matter-adapter-hidden');
					document.getElementById('extension-matter-adapter-pairing-qr-camera-area').classList.remove('extension-matter-adapter-hidden');
					
					const qr_scan_video_el = document.getElementById('extension-matter-adapter-qr-video');
					
			        //const videoContainer = document.getElementById('extension-matter-adapter-video-container');
			        //const camHasCamera = document.getElementById('extension-matter-adapter-cam-has-camera');
			        const camList = document.getElementById('extension-matter-adapter-cam-list');
			        const camHasFlash = document.getElementById('extension-matter-adapter-cam-has-flash');
			        const flashToggle = document.getElementById('extension-matter-adapter-flash-toggle');
			        
					const flashState = document.getElementById('extension-matter-adapter-flash-state');
			        const camQrResult = document.getElementById('extension-matter-adapter-cam-qr-result');
					
					
					const scanner = new QrScanner(
					    qr_scan_video_el,
					    result => {
					    	console.log('decoded qr code:', result);
							scanner.stop();
					    },
						{
							onDecodeError: error => {
								//console.error("There was a decode error?: ", error);
								//camQrResult.textContent = error;
								//camQrResult.style.color = 'inherit';
							},
							highlightScanRegion: true,
							highlightCodeOutline: true,
						},
					);
					console.log("\n\nscanner: ", scanner);
					scanner.setInversionMode('both');
					
			        // for debugging
			        window.scanner = scanner;
					
			        camList.addEventListener('change', event => {
			            scanner.setCamera(event.target.value).then(updateFlashAvailability);
			        });
					
			        flashToggle.addEventListener('click', () => {
			            scanner.toggleFlash() //.then(() => {
			                //flashState.textContent = scanner.isFlashOn() ? 'Flash on' : 'Flash off');
			        });
					
			        const updateFlashAvailability = () => {
			            scanner.hasFlash().then(hasFlash => {
			                console.log("does the selected camera have a flash?", hasFlash);
			                //camHasFlash.textContent = hasFlash;
			                flashToggle.style.display = hasFlash ? 'inline-block' : 'none';
			            });
			        };
					
			        scanner.start().then(() => {
						//console.log("scnr: ", scnr);
			            updateFlashAvailability();
			            // List cameras after the scanner started to avoid listCamera's stream and the scanner's stream being requested
			            // at the same time which can result in listCamera's unconstrained stream also being offered to the scanner.
			            // Note that we can also start the scanner after listCameras, we just have it this way around in the demo to
			            // start the scanner earlier.
			            QrScanner.listCameras(true).then(cameras => cameras.forEach(camera => {
			                const option = document.createElement('option');
			                option.value = camera.id;
			                option.text = camera.label;
			                camList.add(option);
			            }));
			        });
					
			        QrScanner.hasCamera().then(hasCamera => {
			            console.log("camera exists? ", hasCamera);
			            //camHasCamera.textContent = hasCamera
			        });
					
    			});
				
				*/
				
				// Choose to scan with phone
    			this.view.querySelector('#extension-matter-adapter-pairing-qr-choose-scanner-phone').addEventListener('click', () => {
					if(this.debug){
						console.log("matter debug: clicked on big phone button");
					}
    				document.getElementById('extension-matter-adapter-pairing-qr-choose-scanner-area').classList.add('extension-matter-adapter-hidden');
    			});
				
				// Use previously scanned code
    			this.view.querySelector('#extension-matter-adapter-pairing-use-previously-scanned-code').addEventListener('click', () => {
					if(this.debug){
						console.log("matter debug: clicked on use-previously-scanned-code");
					}
    				
					this.pairing_code = this.view.querySelector('#extension-matter-adapter-pairing-code-input').value;
					if(this.debug){
						console.log("matter debug: this.pairing_code is now: ", this.pairing_code);
					}
					if(this.pairing_code.startsWith('MT:')){
						document.getElementById('extension-matter-adapter-pairing-qr-choose-scanner-area').classList.add('extension-matter-adapter-hidden');
						this.show_pairing_start_area();
					}
					else{
						this.pairing_code = '';
						this.view.querySelector('#extension-matter-adapter-pairing-use-previously-scanned-code').classList.add('extension-matter-adapter-hidden');
					}
					
    			});
				

                // Import old pairing codes button
                const import_pairing_codes_button_el = this.view.querySelector('#extension-matter-adapter-export-old-pairing-codes-import-button');
                import_pairing_codes_button_el.addEventListener('click', () => {
                    const import_textarea_el = this.view.querySelector('#extension-matter-adapter-export-old-pairing-codes-textarea');
                    if(import_textarea_el){
                        import_pairing_codes_button_el.classList.add('extension-matter-adapter-faded');
                        setTimeout(() => {
                            import_pairing_codes_button_el.classList.remove('extension-matter-adapter-faded');
                        },5000);
                        let json_to_import = import_textarea_el.value;
                        try{
                            const json = JSON.parse(json_to_import);
                            //this.old_pairing_codes = json;
                            //this.render_old_pairing_codes_list();
                            //import_textarea_el.value = 'Succesfully imported the pairing codes';

                            window.API.postJson(
                                `/extensions/${this.id}/api/ajax`,
                                {'action':'import_pairing_codes', 'pairing_codes':json}
                            ).then((body) => { 
                                if(this.debug){
                                    console.log("matter debug: import_pairing_codes response: ", body);
                                }
                                if(typeof body['state'] == 'boolean' && body['state'] == true){
                                    this.old_pairing_codes = json;
                                    this.render_old_pairing_codes_list();
                                    this.flash_message("Pairing codes successfully imported");
                                    import_textarea_el.classList.add('extension-matter-adapter-green-bg');
                                    setTimeout(() => {
                                        import_textarea_el.classList.remove('extension-matter-adapter-green-bg');
                                    },2000);
                                }
                                else{
                                    this.flash_message("Failed to save pairing codes - controller error");
                                }
                                
                            }).catch((err) => {
                                this.flash_message("Failed to save pairing codes - connection error?");
                                console.error("matter-adapter: caught error calling import_pairing_codes: ", err);
                            });

                            
                        }
                        catch(err){
                            console.error("caught error importing old pairing codes JSON: ", err);
                            this.flash_message("Failed to import old codes. Invalid JSON?");
                        }
                    }
                    
                });



                // Download old pairing codes as file button
                const download_pairing_codes_button_el = this.view.querySelector('#extension-matter-adapter-export-old-pairing-codes-download-button');
                download_pairing_codes_button_el.addEventListener('click', () => {
                    const download_textarea_el = this.view.querySelector('#extension-matter-adapter-export-old-pairing-codes-textarea');
                    if(download_textarea_el){
                        download_pairing_codes_button_el.classList.add('extension-matter-adapter-faded');
                        setTimeout(() => {
                            download_pairing_codes_button_el.classList.remove('extension-matter-adapter-faded');
                        },5000);
                        let content = download_textarea_el.value.trim();
                        try{
                            if (!content) {
                                this.flash_message("Nothing to download?");
                                return;
                            }

                            // If the textarea contents is not valid json, downloading the file will fail
                            const json = JSON.parse(content);
                            
                            try {
                                const blob = new Blob([content], { 
                                    type: 'text/plain;charset=utf-8'
                                });

                                const url = URL.createObjectURL(blob);
                        
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = 'matter_pairing_codes_backup.txt'; 
                        
                                document.body.appendChild(a);
                                a.click();
                        
                                document.body.removeChild(a);
                                URL.revokeObjectURL(url);

                            } catch (err) {
                                console.error('matter adapter: caught error downloading pairing codes textarea contents:', err);
                                this.flash_message("Failed to download pairing codes. Perhaps no permission?");
                            }

                        }
                        catch(err){
                            this.flash_message("Failed to download pairing codes. Invalid JSON?");
                        }
                    }
                    
                });


                
				
				
                // Pairing failed, try again button
    			this.view.querySelector('#extension-matter-adapter-pairing-failed-back-to-the-start-button').addEventListener('click', () => {
    				this.show_pairing_page();
    			});
				
                // Pairing failed, try again button
    			this.view.querySelector('#extension-matter-adapter-pairing-failed-try-again-button').addEventListener('click', () => {
    				this.start_pairing();
    			});
                
    			this.view.querySelector('#extension-matter-adapter-update-certificates-button').addEventListener('click', () => {
    				this.view.querySelector('#extension-matter-adapter-certificates-need-update').classList.add('extension-matter-adapter-hidden');
					this.view.querySelector('#extension-matter-adapter-busy-updating-certificates').classList.remove('extension-matter-adapter-hidden');
    			});
				
            	
				
			
    			this.view.querySelector('#extension-matter-adapter-abort-pairing-button').addEventListener('click', () => {
                    if(this.debug){
						console.log("matter debug: abort pairing button clicked");
					}
                    try{
                        this.view.querySelector('#extension-matter-adapter-content-container').classList.remove('extension-matter-adapter-showing-second-page');
                        this.reset_pairing();
        			}
        			catch(err){
        				if(this.debug){
							console.error("matter debug: caught error aborting pairing ", err);
						}
        			}
    			});
                
                if(!this.kiosk){
                    this.view.querySelector('#extension-matter-adapter-dashboard-button').addEventListener('click', () => {
                        //const dashboard_url = window.location.protocol + '//' + window.location.host + ':5580';
                        const dashboard_url = 'http://' + window.location.host + ':5580';
                        if(this.debug){
                            console.log("opening dashboard_url: ", dashboard_url);
                        }
                        window.open(dashboard_url, '_blank');
                    });
                }

			
                // DEV
                /*
    			this.view.querySelector('#extension-matter-adapter-stop-poll-button').addEventListener('click', () => {
                    if(this.debug){
						console.log("matter adapter: stopping poll?");
					}
                    try{
        				clearInterval(window.matter_adapter_poll_interval);
						this.total_busy_polling_counter = 0;
                        window.matter_adapter_poll_interval = null;
                        if(this.debug){
							console.log("matter adapter: cleared interval");
						}
						
						if(!this.second_page_el){
							this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
						}
						if(this.second_page_el){
	                    	this.second_page_el.classList.remove('extension-matter-adapter-busy-pairing');
						}
						
        			}
        			catch(e){
        				if(this.debug){
							console.log("matter adapter: no interval to clear? ", e);
						}
        			} 
    			});
                */
                
                
                // Show more pairing options button
    			this.view.querySelector('#extension-matter-adapter-show-more-pairing-options-button').addEventListener('click', () => {
    				this.view.querySelector('#extension-matter-adapter-other-pairing-options-container').classList.remove('extension-matter-adapter-hidden');
                    this.view.querySelector('#extension-matter-adapter-show-more-pairing-options-button').classList.add('extension-matter-adapter-hidden');
    			});
                
                
                // Manually entered pairing code button
    			this.view.querySelector('#extension-matter-adapter-save-manual-input-pairing-code-button').addEventListener('click', () => {
                    
                    let input_code = this.view.querySelector('#extension-matter-adapter-pairing-code-input').value;
                    input_code = input_code.replaceAll(' ','');
                    if(input_code.length > 5){
                        this.view.querySelector('#extension-matter-adapter-save-manual-input-pairing-code-button').classList.add('extension-matter-adapter-hidden');
                        
                        if(input_code.startsWith('MT:') && input_code.length > 6){
                            this.pairing_code = input_code;
                            this.show_pairing_start_area();
                            
                            if(this.scan_window){
                                if(this.debug){
                                    console.log("matter adapter: closing previously opened scan window");
                                }
                                this.scan_window.close();
                                this.scan_window = null;
                            }
                            
                        }
                        else{
                            input_code = input_code.replaceAll('-','');
                            if(!isNaN(input_code)){
                                this.pairing_code = input_code;
                                this.show_pairing_start_area();
                            }
                            else{
                                this.flash_message("Pairing code does not seem valid");
                            }

                        }
                        

                        setTimeout(function(){
                            document.getElementById('extension-matter-adapter-save-manual-input-pairing-code-button').classList.remove('extension-matter-adapter-hidden');
                        }, 4000);
                    }
                    else{
                        this.flash_message("Pairing code is not long enough");
                    }
                    
                    
    				//document.getElementById('extension-matter-adapter-other-pairing-options-container').classList.remove('extension-matter-adapter-hidden');
    			});
                
                
                // Save network pairing pin code button
                /*
    			document.getElementById('extension-matter-adapter-save-network-pairing-code-button').addEventListener('click', (event) => {
                    document.getElementById('extension-matter-adapter-save-network-pairing-code-button').classList.add('extension-matter-adapter-hidden');
                    
                    const input_code = document.getElementById('extension-matter-adapter-network-pairing-code-input').value;
                    if(input_code.length > 3){
                        this.pairing_code = input_code;
                        setTimeout(function(){
                            document.getElementById('extension-matter-adapter-save-network-pairing-code-button').classList.remove('extension-matter-adapter-hidden');
                        }, 4000);
                        this.show_pairing_start_area();
                    }
                    
    				//document.getElementById('extension-matter-adapter-other-pairing-options-container').classList.remove('extension-matter-adapter-hidden');
    			});
                */
                
				if(!this.second_page_el){
					this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
				}
				

                // cancel providing wifi credentials button
                this.view.querySelector('#extension-matter-adapter-provide-wifi-cancel-button').addEventListener('click', () => {
                    this.view.querySelector('#extension-matter-adapter-current-wifi-ssid-container').classList.remove('extension-matter-adapter-hidden');
                    this.view.querySelector('#extension-matter-adapter-provide-wifi-container').classList.add('extension-matter-adapter-hidden');
    			});

                // Currently hidden button to pair a new device, and not one that's already on the network
    			this.view.querySelector('#extension-matter-adapter-pairing-network-question-normal-button').addEventListener('click', () => {
    				this.second_page_el.classList.remove('extension-matter-adapter-pairing-questioning');
                    this.second_page_el.classList.add('extension-matter-adapter-pairing-normal');
    			});
                
                // Currently hidden button to pair a device that's already on the network
    			this.view.querySelector('#extension-matter-adapter-pairing-network-question-network-button').addEventListener('click', () => {
    				this.second_page_el.classList.remove('extension-matter-adapter-pairing-questioning');
                    this.second_page_el.classList.add('extension-matter-adapter-pairing-network');
    			});
                
                this.view.querySelector('#extension-matter-adapter-pairing-accept-thing-button').addEventListener('click', () => {
    				const succes_el = this.view.querySelector('#extension-matter-adapter-pairing-success-hint');
                    if(succes_el){
                        succes_el.classList.add('extension-matter-adapter-hidden');
                    }
                    //this.show_pairing_page();
                    this.view.querySelector('#extension-matter-adapter-content-container').classList.remove('extension-matter-adapter-showing-second-page');
                    this.reset_pairing();
    			});

                
                
                /*
    			this.view.querySelector('#extension-matter-adapter-refresh-paired-list-button').addEventListener('click', () => {
    				this.view.querySelector('#extension-matter-adapter-refresh-paired-list-button').classList.add('extension-matter-adapter-hidden');
                    this.view.querySelector('#extension-matter-adapter-paired-devices-list').innerHTML = '<div class="extension-matter-adapter-spinner"><div></div><div></div><div></div><div></div></div>';
                    this.get_init_data();
    			});
				*/
    			
				//this.view.querySelector('#extension-matter-adapter-stop-refreshing-list-button').addEventListener('click', () => {
				//	this.stop_regenerating = true;
				//});

                this.view.querySelector('#extension-matter-adapter-reset-thread-button').addEventListener('click', () => {
					this.html_confirm("Are you sure you want to completely reset Thread? You will have to pair all Thread devices again!", "Reset Thread", () => {
			            window.API.postJson(
							`/extensions/${this.id}/api/ajax`,
							{'action':'reset_thread'}
						).then((body) => { 
							if(this.debug){
			                    console.log("matter debug: reset_thread done. response: ", body);
			                }
                            this.flash_message("Thread reset requested succesfully");
							this.nodez = {};
							this.regenerate_items();
                            
                            /*
                            this.flash_message("Rebooting...");
                            window.API.postJson('/settings/system/actions', {
                                action: 'restartSystem'
                            }).catch(console.error);
                            */
						}).catch((err) => {
                            this.flash_message("Communication error");
							console.error("matter adapter: caught error calling reset_matter: ", err);
						});
					});
				});

                this.view.querySelector('#extension-matter-adapter-reset-matter-button').addEventListener('click', () => {
					this.html_confirm("Are you sure you want to completely reset Matter? This will reboot the controller, and you will have to pair all Matter devices again!", "Reset Matter", () => {
			            window.API.postJson(
							`/extensions/${this.id}/api/ajax`,
							{'action':'reset_matter'}
						).then((body) => { 
							if(this.debug){
			                    console.log("matter debug: reset_matter response: ", body);
			                }
                            this.flash_message("Matter reset requested succesfully");
							this.nodez = {};
							this.regenerate_items();
                            /*
                            this.flash_message("Rebooting...");
                            window.API.postJson('/settings/system/actions', {
                                action: 'restartSystem'
                            }).catch(console.error);
                            */
						}).catch((err) => {
                            this.flash_message("Communication error");
							console.error("matter-adapter: caught error calling reset_matter: ", err);
						});
					});
				});
				
				this.view.querySelector('#extension-matter-adapter-reset-customizations-button').addEventListener('click', () => {
					this.html_confirm("Are you sure you want to forget all device customizations?", "Forget customizations", () => {
			            window.API.postJson(
							`/extensions/${this.id}/api/ajax`,
							{'action':'reset_customizations'}
						).then((body) => { 
							if(this.debug){
			                    console.log("matter debug: reset_customizations response: ", body);
			                }
                            this.flash_message("Customizations removed");
							this.nodez = {};
							this.regenerate_items();
						}).catch((err) => {
                            this.flash_message("Communication error");
							console.error("matter-adapter: caught error calling reset_customizations: ", err);
						});
					});
				});
				
            
            
                // ADD DEVICES PLUS BUTTON
                this.view.querySelector('#extension-matter-adapter-show-second-page-button').addEventListener('click', () => {
                    if(this.debug){
                        console.log("matter debug: clicked on (+) button");
                    }
                    
                    // iPhones need this fix to make the back button lay on top of the main menu button
                    this.view.style.zIndex = '3';
                    this.view.querySelector('#extension-matter-adapter-content-container').classList.add('extension-matter-adapter-showing-second-page');
                    
                    this.show_pairing_page();
    			});
				
				
				this.view.querySelector('#extension-matter-adapter-pairing-use-old-scanned-code').addEventListener('click', () => {
                    
                    const pairing_codes_list_el = this.view.querySelector('#extension-matter-adapter-pairing-old-pairing-codes-list');
                    if(pairing_codes_list_el){
                        if(pairing_codes_list_el.innerHTML == ''){
                            this.get_old_pairing_codes_list();
                        }
                        else{
                            pairing_codes_list_el.innerHTML = '';
                            this.view.querySelector('#extension-matter-adapter-export-old-pairing-codes-container').classList.add('extension-matter-adapter-hidden');
                        }
                    }
					
				});
				
				
				this.view.querySelector('#extension-matter-adapter-pairing-accept-thing-button').addEventListener('click', () => {
					document.getElementById('add-button').click();
				});
                
                // SHOW WIFI PASSWORD CHECKBOX
                this.view.querySelector('#extension-matter-adapter-wifi-show-password-checkbox').addEventListener('change', () => {
                    if(this.debug){
                        console.log("matter debug: clicked on wifi password reveal checkbox");
                    }
                    const checked = this.view.querySelector('#extension-matter-adapter-wifi-show-password-checkbox').checked;
                    if(checked){
                        this.view.querySelector('#extension-matter-adapter-wifi-password').type = 'text';
                    }
                    else{
                        this.view.querySelector('#extension-matter-adapter-wifi-password').type = 'password';
                    }
    			});
				
				
				
				//
				// FIND THREAD RADIO
				//
				
				
                this.view.querySelector('#extension-matter-adapter-find-thread-radio-button').addEventListener('click', (event) => {
                    if(this.debug){
                        console.log("matter debug: clicked on add a Thread radio button");
                    }
					this.started_thread_radio_wizard = true;
					this.thread_network_choice_made = false;
					this.view.querySelector('#extension-matter-adapter-find-thread-radio-button').classList.add('extension-matter-adapter-hidden');
					this.view.querySelector('#extension-matter-adapter-find-thread-radio-container').classList.remove('extension-matter-adapter-hidden');
                    this.view.querySelector('#extension-matter-adapter-find-thread-radio-step1').classList.remove('extension-matter-adapter-hidden');
					
    			});
				
				
                this.view.querySelector('#extension-matter-adapter-find-thread-radio-unplugged-button').addEventListener('click', (event) => {
                    if(this.debug){
                        console.log("matter debug: clicked on find thread radio UNPLUGGED button");
                    }
					window.API.postJson(
						`/extensions/${this.id}/api/ajax`,
						{'action':'find_thread_radio_before'}
					).then((body) => { 
						if(this.debug){
                            console.log("matter debug: find_thread_radio_before response: ", body);
                        }
						this.view.querySelector('#extension-matter-adapter-find-thread-radio-step2').classList.remove('extension-matter-adapter-hidden');
						
					}).catch((err) => {
						console.error("matter-adapter: error calling find_thread_radio_before: ", err);
					});
					
    			});
				
                this.view.querySelector('#extension-matter-adapter-find-thread-radio-plugged-in-button').addEventListener('click', (event) => {
                    if(this.debug){
                        console.log("matter debug: clicked on find thread radio PLUGGED IN button");
                    }
					window.API.postJson(
						`/extensions/${this.id}/api/ajax`,
						{'action':'find_thread_radio'}
					).then((body) => { 
						if(this.debug){
                            console.log("matter debug: find_thread_radio response: ", body);
                        }
						if((typeof body.state == 'boolean' && body.state == true) || (typeof body.thread_radio_serial_port == 'string' && body.thread_radio_serial_port.length > 5)){
							this.view.querySelector('#extension-matter-adapter-find-thread-radio-step1').classList.add('extension-matter-adapter-hidden');
							this.view.querySelector('#extension-matter-adapter-find-thread-radio-step2').classList.add('extension-matter-adapter-hidden');
							this.view.querySelector('#extension-matter-adapter-find-thread-radio-success').classList.remove('extension-matter-adapter-hidden');
							this.view.querySelector('#extension-matter-adapter-find-thread-radio-failed').classList.add('extension-matter-adapter-hidden');
                            this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.remove('extension-matter-adapter-hidden');
                            this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.remove('extension-matter-adapter-faded');
                            if(this.onboarding_complete == false || this.force_onboarding){
                                setTimeout(() => {
                                    // Only move on to the 'fresh or join' step if the user is still at the find-radio step. The main poll may already have moved the wizard on, and the user may already have chosen.
                                    const find_radio_container_el = this.view.querySelector('#extension-matter-adapter-find-thread-radio-container');
                                    if(this.thread_network_choice_made != true && !find_radio_container_el.classList.contains('extension-matter-adapter-hidden')){
                                        this.view.querySelector('#extension-matter-adapter-import-thread-dataset-hint').classList.remove('extension-matter-adapter-hidden');
                                    }
                                    find_radio_container_el.classList.add('extension-matter-adapter-hidden');
                                    this.view.querySelector('#extension-matter-adapter-find-thread-radio-success').classList.add('extension-matter-adapter-hidden');
                                },3000);
                            }
						}
						else{
							this.view.querySelector('#extension-matter-adapter-find-thread-radio-success').classList.add('extension-matter-adapter-hidden');
							this.view.querySelector('#extension-matter-adapter-find-thread-radio-failed').classList.remove('extension-matter-adapter-hidden');
						}
						
					}).catch((err) => {
						console.error("matter-adapter: error calling find_thread_radio: ", err);
					});
					
    			});
				
				/*
                const reveal_advanced_settings_button_el = this.view.querySelector('#extension-matter-adapter-advanced-settings-button');
				if(reveal_advanced_settings_button_el){
					reveal_advanced_settings_button_el.addEventListener('click', (event) => {
	                    if(this.debug){
	                        console.log("matter debug: clicked on advanced settings button");
	                    }
						reveal_advanced_settings_button_el.classList.add('extension-matter-adapter-hidden');
	    			});
				}
                */
                
				
                // Back button, shows main page
                this.view.querySelector('#extension-matter-adapter-back-button-container').addEventListener('click', (event) => {
                    if(this.debug){
                        console.log("matter debug: clicked on back button");
                    }
                    this.view.classList.remove('extension-matter-adapter-pairing-done');
                    this.view.querySelector('#extension-matter-adapter-content-container').classList.remove('extension-matter-adapter-showing-second-page');
                    this.reset_pairing();
    			});
            
            
                // Scroll the content container to the top
                this.view.scrollTop = 0;
            
            

                // Finally, request the first data from the addon's API
                //console.log("Matter adapter: making init data request");
                this.get_init_data();
                
				
            }
            catch(err){
                console.error("Matter adapter: caught error in show(): ", err);
            }
			
			
			
			
			
			
			
			this.waiting_for_main_poll = 0;
			
			this.view.main_poll_interval = setInterval(() => {
				
                if(location.pathname == '/extensions/matter-adapter'){
                    if(this.waiting_for_main_poll > 65){
                        this.waiting_for_main_poll = 0;
                    }
                    
                    if(this.waiting_for_main_poll == 0){
                        window.API.postJson(
                            `/extensions/${this.id}/api/ajax`,
                            {'action':'get_main_poll'}
                        ).then((body) => { 
                            if(this.debug){
                                //console.log("matter adapter: debug: get_main_poll: response body: ", body);
                            }
                            
                            this.parse_body(body);
                            
                            this.waiting_for_main_poll = 0
                        }).catch((err) => {
                            console.error("matter-adapter: caught error calling get_main_poll: ", err);
                            this.waiting_for_main_poll = 0
                        });
                    }
                    this.waiting_for_main_poll++;
                    
                    if(this.wifi_restore_timestamp > 0){
                        this.update_seconds_until_wifi_restore();
                    }
                }
				
			},3000);
            
		}
		
		update_seconds_until_wifi_restore() {
			const wifi_seconds_until_restore_el = this.view.querySelector('#extension-matter-adapter-wifi-restore-countdown');
			if(wifi_seconds_until_restore_el){
				let seconds_remaining_until_wifi_restore = Math.round((this.wifi_restore_timestamp - Date.now()) / 1000);
				if(this.debug){
					console.log("seconds_remaining_until_wifi_restore: ", seconds_remaining_until_wifi_restore);
				}
				if(seconds_remaining_until_wifi_restore > 1){
					wifi_seconds_until_restore_el.innerHTML = 'Turning WiFi back on in ' + seconds_remaining_until_wifi_restore + ' seconds...';
				}
				else{
					wifi_seconds_until_restore_el.innerHTML = '';
					this.wifi_restore_timestamp = 0;
				}
			}
		}
		
	
		// This is called then the user navigates away from the addon. It's an opportunity to do some cleanup. To remove the HTML, for example, or stop running intervals.
		hide() {
			if(this.debug){
                console.log("matter debug: hide called");
            }
            
            try{
				if(window.matter_adapter_poll_interval){
					clearInterval(window.matter_adapter_poll_interval);
					this.total_busy_polling_counter = 0;
				}
                window.matter_adapter_poll_interval = null;
			}
			catch(e){
				//console.log("no interval to clear? ", e);
			}
			
			try{
				setTimeout(() => {
	                if(this.busy_pairing == false && document.getElementById('extension-matter-adapter-menu-item').classList.contains('selected') == false){
	                    this.view.innerHTML = "";
	                }
				},5000);
			}
            catch(err){
                console.error("matter adapter addon: caught error in hide: ", err);
            }
			
		}
    

        show_onboarding_step(step){

            const choose_thread_el = this.view.querySelector('#extension-matter-adapter-choose-thread-container');
            if(choose_thread_el){
                choose_thread_el.classList.add('extension-matter-adapter-hidden');
            }
            const find_radio_el = this.view.querySelector('#extension-matter-adapter-find-thread-radio-container');
            if(find_radio_el){
                find_radio_el.classList.add('extension-matter-adapter-hidden');
            }
            const import_thread_dataset_hint_el = this.view.querySelector('#extension-matter-adapter-import-thread-dataset-hint');
            if(import_thread_dataset_hint_el){
                import_thread_dataset_hint_el.classList.add('extension-matter-adapter-hidden');
            }
            const set_vendor_id_el = this.view.querySelector('#extension-matter-adapter-missing-vendor-id-hint');
            if(set_vendor_id_el){
                set_vendor_id_el.classList.add('extension-matter-adapter-hidden');
            }
            const onboarding_privacy_container_el = this.view.querySelector('#extension-matter-adapter-onboarding-privacy-container');
            if(onboarding_privacy_container_el){
                onboarding_privacy_container_el.classList.add('extension-matter-adapter-hidden');
            }
            

            if(!choose_thread_el || !onboarding_privacy_container_el){
                if(this.debug){
                    console.error("matter debug: show_onboarding_step: missing HTML element(s)");
                }
                return
            }

            if(step == 'start'){
                choose_thread_el.classList.remove('extension-matter-adapter-hidden');
                setTimeout(() => {
                    choose_thread_el.scrollIntoView({'behavior':'smooth','block':'center'});
                },100);
            }
            else if(step == 'find_radio'){
                find_radio_el.classList.remove('extension-matter-adapter-hidden');
                setTimeout(() => {
                    find_radio_el.scrollIntoView({'behavior':'smooth','block':'center'});
                },100);
            }
            else if(step == 'enter_thread_network_code'){
                import_thread_dataset_hint_el.classList.remove('extension-matter-adapter-hidden');
                setTimeout(() => {
                    import_thread_dataset_hint_el.scrollIntoView({'behavior':'smooth','block':'center'});
                },100);
                this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.remove('extension-matter-adapter-hidden');
                this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.remove('extension-matter-adapter-faded');
            }
            else if(step == 'set_vendor_id'){
                set_vendor_id_el.classList.remove('extension-matter-adapter-hidden');
                this.view.querySelector('#extension-matter-adapter-onboarding-enter-thread-network-code-container').classList.add('extension-matter-adapter-hidden');
                this.view.querySelector('#extension-matter-adapter-onboarding-step2-tab').classList.remove('extension-matter-adapter-faded');
                setTimeout(() => {
                    set_vendor_id_el.scrollIntoView({'behavior':'smooth','block':'center'});
                },100);
            }
            else if(step == 'privacy'){
                this.should_set_selected_privacy_network = true;
                onboarding_privacy_container_el.classList.remove('extension-matter-adapter-hidden');
                this.view.querySelector('#extension-matter-adapter-onboarding-step3-tab').classList.remove('extension-matter-adapter-faded');
                setTimeout(() => {
                    onboarding_privacy_container_el.scrollIntoView({'behavior':'smooth','block':'center'});
                },100);
            }
            else if(step == 'done'){
                onboarding_privacy_container_el.classList.add('extension-matter-adapter-hidden');
                this.view.classList.remove('extension-matter-adapter-busy-onboarding');
            }
        }
    
    
        //
        //  INIT
        //
        // This gets the first data from the addon API
        
        get_init_data(){
        
            
            // Load all things, in order to integrate that data with the init data
            try{
                API.getThings().then((things) => {
                    //console.log("Matter: things: ", things);
        
                    this.all_things = things;
                    for (let key in things){
                    
                        try{
                
                            var thing_title = 'unknown';
                            if( things[key].hasOwnProperty('title') ){
                                thing_title = things[key]['title'];
                            }
                            else if( things[key].hasOwnProperty('label') ){
                                thing_title = things[key]['label'];
                            }
                
                            //console.log("thing_title = " + thing_title);
                
                            var thing_id = things[key]['href'].substr(things[key]['href'].lastIndexOf('/') + 1);
                            if(thing_id.startsWith('matter-')){
                                this.title_lookup_table[thing_id] = thing_title;
                            }
                        
                        }
                        catch(err){
                            console.error("Matter adapter: get_init_data: caught error looping over all things: ", err);
                        }
                    }
                    if(this.debug && location.pathname == '/extensions/matter-adapter'){
                        console.log("matter debug: get_init_data: this.all_things: ", this.all_things);
                        console.log("matter debug: get_init_data: this.title_lookup_table: ", this.title_lookup_table);
                    }
                    
                    this.get_init_data2();
                    
                });
            }
            catch(err){
                console.error("matter debug: get_init_data caught error calling API.getThings(): " , err);
                this.request_devices_list();
            }
        }
        
        
        // Gets called after the things have first been requested from the webthings API. Which is needed to get the thing title.
        get_init_data2(){
            if(this.debug){
                console.log("matter debug: in get_init_data2 (getting init from addon api)");
            }
            
	  		// Init
	        window.API.postJson(
	          `/extensions/${this.id}/api/ajax`,
                {'action':'init'}

	        ).then((body) => {
                
                this.parse_body(body);
				
				const pairing_plus_button_el = this.view.querySelector('#extension-matter-adapter-show-second-page-button');
				if(pairing_plus_button_el){
					pairing_plus_button_el.classList.remove('extension-matter-adapter-hidden');
				}

                const check_for_updates_button_el = this.view.querySelector('#extension-matter-adapter-check-for-updates-button');
				if(check_for_updates_button_el){
					check_for_updates_button_el.classList.remove('extension-matter-adapter-hidden');
				}

			
	        }).catch((err) => {
	  			if(this.debug){
					console.error("matter debug: caught ERROR getting INIT data!: ", err);
				}
                setTimeout(() => {
                    if(this.retried_init == false){
                        this.retried_init = true;
                        if(this.debug){
							console.warn("matter debug: restaring get_init_data after earlier attempt failed");
						}
                        this.get_init_data();
                    }
                    
                },15000);
	        });	
        }
    
	
	
    	parse_body(body){
            try{
                // We have now received initial data from the addon, so we can hide the loading spinner by adding the extension-matter-adapter-hidden class to it.
                
				if(this.debug){
					console.log("matter debug: in parse_body.  body: ", body);
				}
				
				if(!this.second_page_el){
					this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
				}
				
				const spinner_el = this.view.querySelector('#extension-matter-adapter-loading');
				if(spinner_el){
					spinner_el.classList.add('extension-matter-adapter-hidden');
				}
				
                let starting_info = {
                    'Setup complete': false,
                    'Available interfaces':'',
                    'Matter network interface':'',
                    'Actual interfaces':'',
                    'Actual Matter network interface':'',
                    'Vendor ID set': false,
                    'Thread radio detected': false,
                    'Thread radio starting': false,
                    'Thread radio ready': false,
                    'Thread network code available': false,
                    'Thread network code loaded': false,
                    'Thread told how to access the internet': false,
                    'Thread running': false,
                    'Matter network interface found':false,
                    'Matter starting in': 0,
                    'Matter starting': false,
                    'Matter server ready': false,
                    'Matter client connected': false,
                    'Matter running': false
                }

                let starting_info_html = '';
            
                // If debug is available in the init data, set the debug value and output the init data to the console
                if(typeof body.debug != 'undefined'){
                    this.debug = body.debug;
                    if(this.debug){
                        // Show big red debug warning
                        if(this.view.querySelector('#extension-matter-adapter-debug-warning')){
                            this.view.querySelector('#extension-matter-adapter-debug-warning').style.display = 'block';
                        }
                    }
                }
            
                //if(this.debug){
                //    console.log("matter debug: parse_body: is_mobile? ", this.is_mobile);
                //}
            

                if(typeof body.onboarding_complete == 'boolean'){
                    if(this.debug){
                        if(body.onboarding_complete){
                            console.log("matter debug: onboarding_complete: ", body.onboarding_complete);
                        }
                        else{
                            console.warn("matter debug: onboarding_complete: ", body.onboarding_complete);
                        }
                    }
                    if(this.force_onboarding){
                        this.onboarding_complete = false;
                    }
                    else{
                        this.onboarding_complete = body.onboarding_complete;
                    }
                    starting_info['Setup complete'] = body.onboarding_complete;

                    if(this.onboarding_complete == false){
                        const onboarding_menu_el = this.view.querySelector('#extension-matter-adapter-onboarding-container');
                        if(onboarding_menu_el){
                            this.view.classList.add('extension-matter-adapter-busy-onboarding');
                        }
                    }
                }


                if(typeof body.matter_network_interface_found == 'boolean'){
                    this.matter_network_interface_found = body.matter_network_interface_found;
                    starting_info['Matter network interface found'] = body.matter_network_interface_found;
                    if(this.onboarding_complete == true){
                        const missing_network_interface_el = this.view.querySelector('#extension-matter-adapter-network-interfaces-is-missing-hint');
                        if(missing_network_interface_el){
                            if(body.matter_network_interface_found){
                                missing_network_interface_el.classList.add('extension-matter-adapter-hidden');
                            }
                            else{
                                missing_network_interface_el.classList.remove('extension-matter-adapter-hidden');
                            }
                        }
                    }
                    else{
                        if(this.just_started == true){
                            this.just_started = false;
                            // start the onboarding from the beginning
                            if(typeof body.missing_vendor_id == 'boolean' && body.missing_vendor_id == true){
                                const choose_thread_container_el = this.view.querySelector('#extension-matter-adapter-choose-thread-container');
                                if(choose_thread_container_el){
                                    choose_thread_container_el.classList.remove('extension-matter-adapter-hidden');
                                }
                            }
                        }
                        
                        
                    }
                }
                if(typeof body.actual_interfaces != 'undefined' && Array.isArray(body.actual_interfaces)){
                    if(this.debug){
                        console.log("matter debug: body.actual_interfaces: ", body.actual_interfaces);
                    }
                    starting_info['Actual interfaces'] = body.actual_interfaces.join(', ');
                    if(this.onboarding_complete == false){
                        if(starting_info['Actual interfaces'] != this.previous_actual_interfaces){
                            this.previous_actual_interfaces = starting_info['Actual interfaces'];
                            const onboarding_advanced_network_select_el = this.view.querySelector('#extension-matter-adapter-onboarding-network-item-advanced-select');
                            if(onboarding_advanced_network_select_el){
                                onboarding_advanced_network_select_el.innerHTML = '';
                                for(let aii = 0; aii < body.actual_interfaces.length; aii++){
                                    const advanced_network_option_el = document.createElement('option');
                                    advanced_network_option_el.setAttribute('value',body.actual_interfaces[aii]);
                                    advanced_network_option_el.textContent = body.actual_interfaces[aii];
                                    onboarding_advanced_network_select_el.appendChild(advanced_network_option_el);
                                }
                                if(typeof body.actual_matter_network_interface == 'string'){
                                    onboarding_advanced_network_select_el.value = body.actual_matter_network_interface;
                                }
                            }
                        }
                    }
                }




                if(typeof body.actual_matter_network_interface != 'undefined'){
                    starting_info['Actual Matter network interface'] = body.actual_matter_network_interface;
                    if(typeof body.actual_matter_network_interface == 'string' && body.actual_matter_network_interface.length > 1){
                        this.view.querySelector('#extension-matter-adapter-onboarding-step3-tab').classList.add('extension-matter-adapter-onboarding-step-complete');
                        this.view.querySelector('#extension-matter-adapter-missing-actual-network-interface').textContent = ' ' + body.actual_matter_network_interface;
                    }
                }


                const update_matter_network_illustration = () => {
                    const selected_network_type = this.view.querySelector('input[name="extension-matter-adapter-onboarding-network-radio-buttons"]:checked').value;
                    if(typeof selected_network_type == 'string'){
                        if(selected_network_type == 'Hotspot (recommended)'){
                            this.view.querySelector('#extension-matter-adapter-onboarding-network-illustration').src = '/extensions/matter-adapter/images/hotspot_enabled.svg';
                        }
                        else if(selected_network_type == 'Home network'){
                            this.view.querySelector('#extension-matter-adapter-onboarding-network-illustration').src = '/extensions/matter-adapter/images/hotspot_disabled.svg';
                        }
                        else if(selected_network_type == 'All networks'){
                            this.view.querySelector('#extension-matter-adapter-onboarding-network-illustration').src = '/extensions/matter-adapter/images/hotspot_all.svg';
                        }
                        else if(selected_network_type == 'Advanced'){
                            const advanced_actual_network = this.view.querySelector('#extension-matter-adapter-onboarding-network-item-advanced-select').value;
                            if(typeof advanced_actual_network == 'string' && (advanced_actual_network == 'uap0' || advanced_actual_network == 'wlan1')){
                                this.view.querySelector('#extension-matter-adapter-onboarding-network-illustration').src = '/extensions/matter-adapter/images/hotspot_enabled.svg';
                            }
                            else{
                                this.view.querySelector('#extension-matter-adapter-onboarding-network-illustration').src = '/extensions/matter-adapter/images/hotspot_disabled.svg';
                            }
                        }
                    }
                }
                
                const privacy_networks_container_el = this.view.querySelector('#extension-matter-adapter-onboarding-privacy-networks-container');
                if(privacy_networks_container_el){
                    privacy_networks_container_el.addEventListener('click', () => {
                        setTimeout(() => {
                            update_matter_network_illustration();
                        },100);
                    });
                }
                
                if(typeof body.matter_network_interface == 'string'){
                    starting_info['Matter network interface'] = body.matter_network_interface;
                }


                if(typeof body.available_interfaces != 'undefined' && Array.isArray(body.available_interfaces)){
                    this.available_interfaces = body.available_interfaces;
                    starting_info['Available interfaces'] = body.available_interfaces.join(", ");
                    
                    if(this.should_set_selected_privacy_network){
                        this.should_set_selected_privacy_network = false;
                        const privacy_networks_container_el = this.view.querySelector('#extension-matter-adapter-onboarding-privacy-networks-container');
                        if(privacy_networks_container_el){
                            if(this.debug){
                                console.log("matter debug:  body.available_interfaces: ", body.available_interfaces);
                            }

                            for(let cn = 0; cn < privacy_networks_container_el.children.length; cn++){
                                const item_interface_el = privacy_networks_container_el.children[cn];
                                if(item_interface_el){
                                    const item_interface = item_interface_el.getAttribute('data-interface');
                                    if(this.debug){
                                        console.log("matter debug: privacy network radio buttons: checking if  item_interface in available_interfaces: ", item_interface, body.available_interfaces);
                                    }

                                    const radio_checkbox_el = item_interface_el.querySelector('input');
                                    if(radio_checkbox_el){
                                        if(typeof body.matter_network_interface == 'string' && body.matter_network_interface == item_interface){
                                            radio_checkbox_el.checked = true;
                                            update_matter_network_illustration();
                                        }
                                    }
                                    

                                    /*
                                    if(body.available_interfaces.indexOf(item_interface) == -1){
                                        item_interface_el.classList.add('extension-matter-adapter-faded');
                                    }
                                    else{
                                        item_interface_el.classList.remove('extension-matter-adapter-faded');
                                    }
                                    */
                                }
                                else{
                                    console.error("could not find onboarding privacy network selection radio button item");
                                }
                                
                                //radio_button_option_el = privacy_networks_container_el.querySelector('div[data-interface="' + body.available_interfaces[ai] + '"');
                            }
                            
                        }
                    }
                    
                    
                }

                
				
                if(typeof body.use_hotspot == 'boolean' && typeof body.hotspot_addon_installed == 'boolean' && typeof body.wifi_credentials_available != 'undefined'){
                    this.hotspot_addon_installed = body.hotspot_addon_installed;
                    this.use_hotspot = body.use_hotspot;
                    this.wifi_credentials_available = body.wifi_credentials_available;
                    /*
                    if(this.use_hotspot && !this.hotspot_addon_installed){
                        document.getElementById('extension-matter-adapter-install-hotspot-hint').classList.remove('extension-matter-adapter-hidden');
                    }
                    else if(!this.wifi_credentials_available){
                        document.getElementById('extension-matter-adapter-missing-wifi-credentials-hint').classList.remove('extension-matter-adapter-hidden');
                    }
                    */
                }
				
				if(typeof body.use_hotspot == 'boolean'){
					this.use_hotspot = body.use_hotspot;
					const hotspot_hint_el = this.view.querySelector('#extension-matter-adapter-install-hotspot-hint');
					if(hotspot_hint_el){
						if(body.use_hotspot == false){
							hotspot_hint_el.classList.remove('extension-matter-adapter-hidden');
						}
						else{
							hotspot_hint_el.classList.add('extension-matter-adapter-hidden');
						}
						
					}
				}


                if(typeof body.has_thread_dataset == 'boolean' && typeof body.should_create_thread_mesh == 'boolean' && typeof body.found_new_thread_radio == 'boolean' && typeof body.found_thread_radio_again == 'boolean'){

                    this.has_thread_dataset = body.has_thread_dataset;
                    const import_thread_dataset_hint_el = this.view.querySelector('#extension-matter-adapter-import-thread-dataset-hint'); // hint on the main page
                    const has_dataset_hint_el = this.view.querySelector('#extension-matter-adapter-has-dataset-hint'); // hint on the thread tab
                    
                    if(import_thread_dataset_hint_el){
                        if(body.found_new_thread_radio || body.found_thread_radio_again){

                            this.view.querySelector('#extension-matter-adapter-onboarding-step1-tab').classList.add('extension-matter-adapter-onboarding-step-complete');

                            if(body.has_thread_dataset){
                                this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.add('extension-matter-adapter-onboarding-step-complete');
                                this.view.querySelector('#extension-matter-adapter-onboarding-step2-tab').classList.remove('extension-matter-adapter-faded');
                            }
                            
                            if(this.onboarding_complete == false){
                                this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.remove('extension-matter-adapter-hidden');
                                this.view.querySelector('#extension-matter-adapter-onboarding-step1b-tab').classList.remove('extension-matter-adapter-faded');
                            }
                            else{
                                if(has_dataset_hint_el && import_thread_dataset_hint_el){
                                    if(body.has_thread_dataset == false && body.should_create_thread_mesh == false){
                                        has_dataset_hint_el.textContent = 'No Thread network code created or imported yet';
                                        import_thread_dataset_hint_el.classList.remove('extension-matter-adapter-hidden');
                                    }
                                    else if(body.has_thread_dataset){
                                        has_dataset_hint_el.textContent = 'This controller has a Thread network code';
                                        import_thread_dataset_hint_el.classList.add('extension-matter-adapter-hidden');

                                    }
                                    else if(body.should_create_thread_mesh){
                                        has_dataset_hint_el.textContent = 'Busy creating a brand new Thread network...';
                                        import_thread_dataset_hint_el.classList.add('extension-matter-adapter-hidden');
                                    }
                                }
                            }
                            
                        }
                    }
                    
                    starting_info['Thread network code available'] = body.has_thread_dataset;
                }

            
                if(typeof body.help_thread_devices_to_connect_to_the_internet == 'boolean' && typeof body.thread_netdata_registered == 'boolean'){
                    if(body.help_thread_devices_to_connect_to_the_internet == true){
                        starting_info['Thread told how to access the internet'] = body.thread_netdata_registered;
                    }
                    else if(typeof starting_info['Thread told how to access the internet'] == 'boolean'){
                        delete starting_info['Thread told how to access the internet'];
                    }
                }
                
                if(typeof body.reconnected_devices != 'undefined'){
                    this.reconnected_devices = body.reconnected_devices;
                }
                


                if(typeof body.thread_netdata_registered == 'boolean'){
                    const thread_netdata_hint_el = this.view.querySelector('#extension-matter-adapter-thread-netdata-hint');
                    if(thread_netdata_hint_el){
                        if(body.thread_netdata_registered == true){
                            thread_netdata_hint_el.textContent = '🌐 Networking details have been shared with the Thread network';
                        }
                        else{
                            thread_netdata_hint_el.textContent = '';
                        }
                    }
                }


                if(typeof body.thread_network_name == 'string'){
                    const thread_network_name_el = this.view.querySelector('#extension-matter-adapter-thread-network-name');
                    if(thread_network_name_el){
                        thread_network_name_el.textContent = body.thread_network_name;
                    }
                }

                if(typeof body.thread_state_info == 'string'){
                    const thread_state_info_hint_el = this.view.querySelector('#extension-matter-adapter-thread-state-info');
                    if(thread_state_info_hint_el){
                        thread_state_info_hint_el.textContent = body.thread_state_info;
                    }
                }
                if(typeof body.thread_netdata_info == 'string'){
                    const thread_state_info_hint_el = this.view.querySelector('#extension-matter-adapter-thread-netdata-info');
                    if(thread_state_info_hint_el){
                        thread_state_info_hint_el.textContent = body.thread_netdata_info;
                    }
                }
                

                if(typeof body.missing_vendor_id == 'boolean'){
                    starting_info['Vendor ID set'] = !body.missing_vendor_id;
                    if(this.debug){
                        console.log("matter debug: body.missing_vendor_id: ", body.missing_vendor_id);
                    }

                    
                    if(body.missing_vendor_id == false){
                        const onboarding_step2_tab = this.view.querySelector('#extension-matter-adapter-onboarding-step2-tab');
                        if(onboarding_step2_tab){
                            onboarding_step2_tab.classList.add('extension-matter-adapter-onboarding-step-complete');
                            this.view.querySelector('#extension-matter-adapter-onboarding-step3-tab').classList.remove('extension-matter-adapter-faded');
                            this.view.querySelector('#extension-matter-adapter-onboarding-vendor-id-input').setAttribute('placeholder','* * * *');
                            this.view.querySelector('#extension-matter-adapter-missing-vendor-id-already-set-hint').classList.remove('extension-matter-adapter-hidden');
                        }
                        
                    }

                    if(this.onboarding_complete == true){
                        const vendor_id_hint_el = this.view.querySelector('#extension-matter-adapter-missing-vendor-id-hint');
                        if(vendor_id_hint_el){
                            if(body.missing_vendor_id == true){
                                vendor_id_hint_el.classList.remove('extension-matter-adapter-hidden');
                            }
                            else{
                                vendor_id_hint_el.classList.add('extension-matter-adapter-hidden');
                            }
                        }
                    }
                }

                
                
                if(typeof body.nodez != 'undefined'){
                    //if(this.debug){
                    //    console.log("matter debug: parse_body: received nodez: ", body.nodez);
                    //}
                    this.nodez = body.nodez;
                    const nodes_string = JSON.stringify(body.nodez, null, 4);
					const devices_list_pre_el = this.view.querySelector('#extension-matter-adapter-paired-devices-list-pre')
                    if(devices_list_pre_el){
                    	devices_list_pre_el.innerHTML = nodes_string;
                    }
					
					this.regenerate_items();
					
                    
                    //if(body.nodez.length > 0){
                        
					//}
                }
				if(typeof body.old_pairing_codes_count == 'number'){
					this.old_pairing_codes_count = body.old_pairing_codes_count;
				}
                
                if(typeof body.wifi_credentials_available == 'boolean' && typeof body.wifi_ssid == 'string' && this.busy_entering_wifi_credentials == false){
                    if(body.wifi_credentials_available && body.wifi_ssid != ""){
						const wifi_ssid_el = this.view.querySelector('#extension-matter-adapter-current-wifi-ssid');
						if(wifi_ssid_el){
                            wifi_ssid_el.innerText = body.wifi_ssid;
                            this.view.querySelector('#extension-matter-adapter-current-wifi-ssid-container').classList.remove('extension-matter-adapter-hidden');
                            this.view.querySelector('#extension-matter-adapter-provide-wifi-container').classList.add('extension-matter-adapter-hidden');
							this.view.querySelector('#extension-matter-adapter-pairing-step-wifi-explanation').classList.add('extension-matter-adapter-hidden');
						}
                        
                    }
                }
                

                if(typeof body.last_update_check_seconds_ago == 'number' && typeof body.last_update_check_response_seconds_ago == 'number' ){
                    const content_container_el = this.view.querySelector('#extension-matter-adapter-content-container');
                    if(content_container_el){
                        if(body.last_update_check_seconds_ago < 10 || body.last_update_check_response_seconds_ago < 10){
                            this.view.querySelector('#extension-matter-adapter-content-container').classList.add('extension-matter-adapter-busy-checking-for-updates');
                        }
                        else{
                            this.view.querySelector('#extension-matter-adapter-content-container').classList.remove('extension-matter-adapter-busy-checking-for-updates');
                        }
                    }
				}
                
                
                /*
                // Generate the list of items
                if(typeof body.items_list != 'undefined'){
                    this.items = body['items_list'];
                    this.regenerate_items(body['items_list']);
                }
                */
				
				
                if(typeof body.disable_matter_dashboard == 'boolean' && body.disable_matter_dashboard == false){
                    const matter_dashboard_link_container_el = this.view.querySelector('#extension-matter-adapter-dashboard-link-container');
                    if(matter_dashboard_link_container_el){
                        matter_dashboard_link_container_el.classList.remove('extension-matter-adapter-hidden');
                    }
                }

                if(typeof body.matter_collision_detected == 'boolean' && body.matter_collision_detected == true){
                    const matter_fabric_collision_hint_el = this.view.querySelector('#extension-matter-adapter-fabric-collision-hint');
                    if(matter_fabric_collision_hint_el){
                        matter_fabric_collision_hint_el.classList.remove('extension-matter-adapter-hidden');
                    }
                }

                
				
				// MAIN POLL
				if(typeof body.matter_client_connected == 'boolean' && typeof body.found_new_thread_radio == 'boolean' && typeof body.found_thread_radio_again == 'boolean' && typeof body.thread_running == 'boolean' ){
					const still_starting_el = this.view.querySelector('#extension-matter-adapter-still-starting-hint');
					if(still_starting_el){
                        if(this.debug){
                            console.log("this.matter_client_connected_count: ", this.matter_client_connected_count);
                        }
						if(body.matter_client_connected == false || ((body.found_new_thread_radio || body.found_thread_radio_again) && body.thread_running == false)){
                            this.matter_client_connected_count = 0;
							still_starting_el.classList.remove('extension-matter-adapter-hidden');
						}
						else{
                            if(this.matter_client_connected_count < 5){
                                this.matter_client_connected_count++;
                                if(this.debug){
                                    console.log("matter debug: this.matter_client_connected_count: ", this.matter_client_connected_count);
                                }
                            }
                            else{
                                still_starting_el.classList.add('extension-matter-adapter-hidden');
                            }
						}
					}
				}
                if(typeof body.matter_client_connected == 'boolean'){
                    starting_info['Matter client connected'] = body.matter_client_connected;
                }

                if(typeof body.thread_radio_baudrate == 'number' && typeof body.thread_radio_baudrate_confirmed == 'boolean'){
                    starting_info['Thread radio baud rate'] = body.thread_radio_baudrate + (body.thread_radio_baudrate_confirmed ? '' : ' (not confirmed yet)');
                }
                if(typeof body.otbr_last_error_lines != 'undefined' && Array.isArray(body.otbr_last_error_lines) && body.otbr_last_error_lines.length){
                    // otbr-agent output, so escape it before it ends up in innerHTML
                    const last_otbr_error = String(body.otbr_last_error_lines[body.otbr_last_error_lines.length - 1]).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                    starting_info['Thread agent last error'] = last_otbr_error;
                    if(this.debug){
                        console.warn("matter debug: last otbr-agent error lines: ", body.otbr_last_error_lines);
                    }
                }
                
                if(typeof body.matter_server_running == 'boolean'){
                    starting_info['Matter server ready'] = body.matter_server_running;
                }

                if(typeof body.matter_running == 'boolean'){
                    starting_info['Matter running'] = body.matter_running;
                }

                if(typeof body.seconds_until_starting_matter == 'number'){
                    starting_info['Matter starting in'] = body.seconds_until_starting_matter;
                }
                

                /*
                if(typeof body.found_thread_radio_again == 'boolean' && typeof body.found_new_thread_radio == 'boolean' && typeof body.thread_radio_serial_port == 'string'){
                    if(body.thread_radio_serial_port != '' && (body.found_thread_radio_again == true || body.found_new_thread_radio == true)){
                        starting_info['Thread radio detected'] = true;
                    }
                }
                */

                if(typeof body.found_thread_radio_again == 'boolean' && typeof body.found_new_thread_radio == 'boolean'){
                    if(this.debug){
                        console.log("matter debug: for starting_info: body.found_new_thread_radio: ", body.found_new_thread_radio);
                        console.log("matter debug: for starting_info: body.found_thread_radio_again: ", body.found_thread_radio_again);
                    }
                    

                    if(body.found_thread_radio_again == true || body.found_new_thread_radio == true){
                        starting_info['Thread radio detected'] = true;
                    }
                    if(this.debug){
                        console.log("matter debug: starting_info['Thread radio detected']: " + starting_info['Thread radio detected']);
                    }
                }
				
				const thread_details_el = this.view.querySelector('#extension-matter-adapter-thread-radio-details');
				if(thread_details_el){
					if(typeof body.found_thread_radio_again == 'boolean' && typeof body.found_new_thread_radio == 'boolean'){
						thread_details_el.innerHTML = '';
                        const add_radio_button_container_el = this.view.querySelector('#extension-matter-adapter-find-thread-radio-button-container');
						if(body.found_new_thread_radio){
							thread_details_el.innerHTML += '<span>NEW Thread radio detected</span>';
                            if(add_radio_button_container_el){
                                add_radio_button_container_el.classList.add('extension-matter-adapter-hidden');
                            }
							this.started_thread_radio_wizard = false;
							// The backend may detect the new radio by itself before the user clicks "It's plugged in". If the wizard was open, move on to the 'fresh or join' step.
							const find_radio_container_el = this.view.querySelector('#extension-matter-adapter-find-thread-radio-container');
							if(this.thread_network_choice_made != true && !find_radio_container_el.classList.contains('extension-matter-adapter-hidden') && (this.onboarding_complete == false || this.force_onboarding) && body.has_thread_dataset == false && body.should_create_thread_mesh == false){
								this.show_onboarding_step('enter_thread_network_code');
							}
							find_radio_container_el.classList.add('extension-matter-adapter-hidden');
		                    this.view.querySelector('#extension-matter-adapter-find-thread-radio-step2').classList.add('extension-matter-adapter-hidden');
						}
						else if(body.found_thread_radio_again){
							this.started_thread_radio_wizard = false;
							thread_details_el.innerHTML += '<span>Thread radio detected</span>';
                            if(add_radio_button_container_el){
                                add_radio_button_container_el.classList.add('extension-matter-adapter-hidden');
                            }
						}
						else{
							thread_details_el.innerHTML += '<span>No Thread radio detected</span><span style="font-style:italic">Only WiFi Matter devices can be paired</span>';
							if(this.debug){
								console.warn("matter adapter: debug: No Thread radio detected (yet)");
							}

                            if(add_radio_button_container_el && this.started_thread_radio_wizard == false){
                                add_radio_button_container_el.classList.remove('extension-matter-adapter-hidden');
                            }
						}
					}

					
					if(typeof body.thread_error == 'string' && body.thread_error.length > 1){
						thread_details_el.innerHTML += '<span class="extension-matter-adapter-error">' + body.thread_error + '</span>';
					}
					else if(typeof body.thread_running == 'boolean' && typeof body.otbr_started == 'boolean'){
						if(body.thread_running){
							thread_details_el.innerHTML += '<span>Thread network is ready</span>';
						}
						else if(body.otbr_started){
							thread_details_el.innerHTML += '<span>Thread network is starting...</span>';
						}
						else{
							if(this.debug){
								console.warn("matter adapter: debug: otbr not started (yet)");
							}
                            //thread_details_el.innerHTML += '<span>Thread network not starting yet</span>';
						}
					}
                    if(typeof body.thread_running == 'boolean'){
                        starting_info['Thread running'] = body.thread_running;
                        if(body.thread_running){
                            this.view.classList.add('extension-matter-adapter-thread-running');
                        }
                        else{
                            this.view.classList.remove('extension-matter-adapter-thread-running');
                        }
                    }
                    if(typeof body.otbr_started == 'boolean'){
                        starting_info['Thread radio ready'] = body.otbr_started;
                    }

                    
					
					if(this.debug && typeof body.thread_radio_is_alive_seconds_ago != 'undefined'){
						if(typeof body.thread_radio_is_alive_seconds_ago == 'number'){
							console.log("matter adapter: debug: thread_radio_is_alive_seconds_ago: ", body.thread_radio_is_alive_seconds_ago);
						}
						else{
							console.error("matter adapter: debug: thread_radio_is_alive_seconds_ago was not a number: ", typeof body.thread_radio_is_alive_seconds_ago);
						}
					}
					
					if(typeof body.thread_radio_is_alive_seconds_ago == 'number'){
						if(body.thread_radio_is_alive_seconds_ago <= 60){
							thread_details_el.classList.remove('extension-matter-adapter-thread-radio-is-not-responding');
						}
						else{
							if(body.thread_radio_is_alive_seconds_ago > 60){
								if(body.thread_radio_is_alive_seconds_ago < 181){
									thread_details_el.innerHTML += '<span class="extension-matter-adapter-thread-radio-seems-down-warning">Thread radio last responded ' + body.thread_radio_is_alive_seconds_ago  + ' seconds ago</span>';
								}
								else if(body.thread_radio_is_alive_seconds_ago < 600){
									thread_details_el.innerHTML += '<span class="extension-matter-adapter-thread-radio-seems-down-warning">Thread radio last responded ' + Math.round(body.thread_radio_is_alive_seconds_ago/60)  + ' minutes ago</span>';
								}
								else{
									thread_details_el.innerHTML += '<span class="extension-matter-adapter-thread-radio-seems-down-warning">Thread will restart once the radio is plugged back in.</span>';
								}
							}
							thread_details_el.classList.add('extension-matter-adapter-thread-radio-is-not-responding');
						}
					}
					

                    if(this.current_tab == 'advanced' && typeof body.last_received_server_info == 'object' && body.last_received_server_info != null){
                        const server_info_el = this.view.querySelector('#extension-matter-adapter-extension-server-info');
                        if(server_info_el){
                            let matter_server_info = body.last_received_server_info;

                            if(typeof body.matter_server_type == 'string'){
                                matter_server_info['Matter server type'] = body.matter_server_type;
                                //starting_info_el.innerHTML += '<div class="extension-matter-adapter-flex-between extension-matter-adapter-starting-checklist-item-irrelevant extension-matter-adapter-show-if-developer"><span>Matter server type</span><span>' + body.matter_server_type + '</span></div>';
                            }
                            
                            server_info_el.textContent = JSON.stringify(body.last_received_server_info,null,4).replaceAll('{','').replaceAll('}','').replaceAll('"','').replaceAll(',','');
                        }
                    }


                    if(typeof body.busy_discovering == 'boolean'){
	                    this.busy_discovering = body.busy_discovering;
                        if(this.busy_discovering){
                            this.view.querySelector('#extension-matter-adapter-content-container').classList.add('extension-matter-adapter-busy-discovering');
                        }
                        else{
                            this.view.querySelector('#extension-matter-adapter-content-container').classList.remove('extension-matter-adapter-busy-discovering');
                        }
	                }

				}
                else{
                    if(this.debug){
                        console.log("matter debug: extension-matter-adapter-thread-radio-details element not found");
                    }
                }
				
				if(typeof body.wifi_restore_countdown == 'number'){
					this.wifi_restore_timestamp = Date.now() + (body.wifi_restore_countdown * 1000);
					this.update_seconds_until_wifi_restore();
				}
				
				
				if(!this.second_page_el){
					this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
				}
				
                if(typeof body.busy_pairing == 'boolean'){
					if(body.busy_pairing != this.busy_pairing){
						if(this.debug){
							console.warn("matter debug:  parse body: PAIRING STATE CHANGED from,to:", this.busy_pairing, body.busy_pairing);
						}
					}
                    this.busy_pairing = body.busy_pairing;
					if(this.debug){
                        console.log("matter debug: parse body: this.busy_pairing is now: ", this.busy_pairing);
					}
                    if(this.busy_pairing){
                        this.view.classList.add('extension-matter-adapter-busy-pairing');
                    }
                    else{
                        this.view.classList.remove('extension-matter-adapter-busy-pairing');
                    }

                    if(typeof body.pairing_activity_seconds_ago == 'number'){
                        if(this.busy_pairing && body.pairing_activity_seconds_ago > 90){
                            if(this.debug){
                                console.warn("matter debug: pairing is taking too long, no pairing phase change in over 90 seconds: ", body.pairing_activity_seconds_ago);
                            }
                            this.view.classList.add('extension-matter-adapter-pairing-timeout');
                        }
                        else{
                            this.view.classList.remove('extension-matter-adapter-pairing-timeout');
                        }
                    }
                    
                }
				
				
				if(typeof body.pairing_phase == 'number'){
					const pairing_progress_bar_el = this.view.querySelector('#extension-matter-adapter-pairing-progress-bar');
					if(pairing_progress_bar_el){
						const pairing_progress_bar_container_el = this.view.querySelector('#extension-matter-adapter-pairing-progress-bar-container');
						
						let progress_bar_width = body.pairing_phase;
						if(progress_bar_width < 0){
							progress_bar_width = 0;
							pairing_progress_bar_container_el.style.background = 'rgba(0,0,0,.3)';
						}
						else{
							if(progress_bar_width >= 100){
								progress_bar_width = 100;
								pairing_progress_bar_container_el.style.background = 'green';
                                
							}
							else{
								pairing_progress_bar_container_el.style.background = 'rgba(0,0,0,.3)';
							}
						}
						pairing_progress_bar_el.style.width = progress_bar_width + '%';
					}
					
				}
				
				if(typeof body.pairing_phase_message == 'string'){
					const pairing_progress_message_el = this.view.querySelector('#extension-matter-adapter-pairing-progress-message');
					if(pairing_progress_message_el){
						pairing_progress_message_el.textContent = body.pairing_phase_message;
					}
					
					if(body.pairing_phase_message == 'Pairing completed successfully'){
						this.view.classList.add('extension-matter-adapter-pairing-done');
                        this.view.classList.remove('extension-matter-adapter-busy-pairing');
                        
						const busy_pairing_indicator_el = this.view.querySelector('#extension-matter-adapter-busy-pairing-indicator');
						if(busy_pairing_indicator_el){
							busy_pairing_indicator_el.classList.add('extension-matter-adapter-hidden');
						}
                        
						
						const succes_el = this.view.querySelector('#extension-matter-adapter-pairing-success-hint');
						if(succes_el){
							succes_el.classList.remove('extension-matter-adapter-hidden');
						}
						
						
						
					}
					
				}
				
				if(typeof body.pairing_attempt == 'number'){
					const pairing_attempt_el = this.view.querySelector('#extension-matter-adapter-pairing-attempt');
					if(pairing_attempt_el){
						pairing_attempt_el.textContent = "Pairing attempt " + (body.pairing_attempt + 1) + " of 5";
					}
				
				
					
					// PAIRING FAILED?
	                if(typeof body.pairing_failed == 'boolean' && typeof body.pairing_attempt == 'number'){
					
						if(body.pairing_failed == true && body.pairing_attempt >= 5){

                            if(!this.second_page_el){
                                this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
                            }
                            /*
							if(this.view.classList.contains('extension-matter-adapter-busy-pairing')){
                                this.view.classList.remove('extension-matter-adapter-busy-pairing');
                            }
                            */
						
							if(this.busy_pairing){
	                            if(this.debug){
	                                console.log("matter debug: MATTER PAIRING FAILED");
	                            }
                                this.view.classList.add('extension-matter-adapter-pairing-done');
                                this.view.classList.remove('extension-matter-adapter-busy-pairing');

                                const pairing_failed_el = this.view.querySelector('#extension-matter-adapter-pairing-failed-hint');
                                if(pairing_failed_el){
                                    pairing_failed_el.classList.remove('extension-matter-adapter-hidden');
                                    pairing_failed_el.scrollIntoView({'block':'center', 'behavior':'smooth'});
                                }

	                            try{
									if(window.matter_adapter_poll_interval){
										clearInterval(window.matter_adapter_poll_interval);
										this.total_busy_polling_counter = 0;
									}
	                                window.matter_adapter_poll_interval = null;
	                			}
	                			catch(e){
	                				//console.log("no interval to clear? ", e);
	                			}
	                            this.busy_pairing = false;
							}
						}
                    
	                    //this.regenenerate_items();
	                }
				
				}
				
				if(typeof body.extension_cable_recommended == 'boolean' && body.extension_cable_recommended == true){
					const cable_hint_el = this.view.querySelector('#extension-matter-adapter-extension-cable-hint');
                    if(cable_hint_el){
                        cable_hint_el.classList.remove('extension-matter-adapter-hidden');
                    }
				}
				
                
				if(typeof body.decoded_pairing_code != 'undefined'){
					if(this.debug){
						console.warn("decoded_pairing_code: ", body.decoded_pairing_code);
					}
				}
				
				if(typeof body.noise_delta == 'number'){
					if(this.debug){
						console.log("body.noise_delta: ", body.noise_delta);
					}
					const noise_el = this.view.querySelector('#extension-matter-adapter-thread-radio-noise');
					if(noise_el){
						noise_el.textContent = body.noise_delta;
					}
				}

                if(typeof body.timeout_delta == 'number'){
					if(this.debug){
						console.log("body.timeout_delta: ", body.timeout_delta);
					}
					const timeout_el = this.view.querySelector('#extension-matter-adapter-thread-radio-timeouts');
					if(timeout_el){
						timeout_el.textContent = body.timeout_delta;
					}
				}

                if(typeof body.thread_channel == 'number'){
					if(this.debug){
						console.log("body.thread_channel: ", body.thread_channel);
					}
					const thread_channel_el = this.view.querySelector('#extension-matter-adapter-thread-radio-channel');
					if(thread_channel_el){
						thread_channel_el.textContent = body.thread_channel;
					}
				}

                if(typeof body.thread_dataset_loaded == 'boolean'){
					if(this.debug){
						console.log("body.thread_dataset_loaded: ", body.thread_dataset_loaded);
					}
					const thread_dataset_loaded_el = this.view.querySelector('#extension-matter-adapter-thread-dataset-loaded');
					if(thread_dataset_loaded_el){
						thread_dataset_loaded_el.textContent = body.thread_dataset_loaded;
					}
                    starting_info['Thread network code loaded'] = body.thread_dataset_loaded;
				}

				if(typeof body.thread_diagnostics != 'undefined' && typeof body.general_diagnostics != 'undefined' && typeof body.eid_cache != 'undefined' && typeof body.my_neighbortable != 'undefined' && typeof body.my_rloc16 == 'string' && typeof body.my_extaddr != 'undefined'){
                    if(this.debug){
						console.log("Received Thread diagnostics data for generating a map");
					}
                    
                    const stringified_thread_diagnostics = JSON.stringify(body.thread_diagnostics);
                    
                    this.eid_cache = body.eid_cache;
                    this.my_neighbortable = body.my_neighbortable;
                    this.my_rloc16 = body.my_rloc16;
                    this.my_extaddr = body.my_extaddr;
                    this.general_diagnostics = body.general_diagnostics;
                    this.thread_diagnostics = body.thread_diagnostics;
                    //if(this.previous_thread_diagnostics != stringified_thread_diagnostics){
                    //    this.previous_thread_diagnostics = stringified_thread_diagnostics;

                        
                        if(stringified_thread_diagnostics.length > 10){
                            this.generate_map();
                        }
                        else{
                            //this.flash_message('Not enough data to generate a map yet');
                            const viz_container_el = this.view.querySelector('#extension-matter-adapter-viz-graph-container');
                            if(viz_container_el){
                                viz_container_el.innerHTML = '<div id="extension-matter-adapter-viz-graph-no-data-hint" class="extension-matter-adapter-flex-center"><h3>Not enough data to generate a map yet</h3><p>After a reboot it can take a while before paired devices share network diagnostics data.</p></div>';
                            }
                        }
                        
                    
                    
                        /*
                        const map_tab_el = this.view.querySelector('#extension-matter-adapter-tab-map');
                        if(map_tab_el){
                            if(map_tab_el.classList.contains('extension-matter-adapter-hidden') == false){
                                if(this.debug){
                                    console.log("matter debug: map: got fresh different map data. calling generate_map() again");
                                }
                                
                            }
                        }
                        */
                    //}
                    if(this.debug){
                        console.log("body.thread_diagnostics: ", body.thread_diagnostics);
                    }
                    const thread_map_el = this.view.querySelector('#extension-matter-adapter-thread-map');
                    if(thread_map_el){
                        thread_map_el.textContent = JSON.stringify(body.thread_diagnostics,null,4);
                    }
                }

                if(typeof body.thread_radio_serial_port == 'string'){
                    if(this.debug){
                        console.log("body.thread_radio_serial_port: ", body.thread_radio_serial_port);
                    }
					
                    if(this.start_thread_radio_serial_port_el == null){
                        this.start_thread_radio_serial_port_el = this.view.querySelector('#extension-matter-adapter-thread-radio-serial-port');
                    }
					if(this.start_thread_radio_serial_port_el){
						this.start_thread_radio_serial_port_el.textContent = body.thread_radio_serial_port.replaceAll('_',' ');
					}
					/*
                    this.start_thread_radio_wizard_button_container_el = this.view.querySelector('#extension-matter-adapter-find-thread-radio-button-container');
                    if(this.start_thread_radio_wizard_button_container_el){
                        if(
                            (typeof body.thread_radio_serial_port == 'object' && body.thread_radio_serial_port == null) ||
                            (typeof body.thread_radio_went_missing == 'boolean' && body.thread_radio_went_missing == true)
                        ){
                            this.start_thread_radio_wizard_button_container_el.classList.remove('extension-matter-adapter-hidden');
                        }
                        else{
                            this.start_thread_radio_wizard_button_container_el.classList.add('extension-matter-adapter-hidden');
                        }
                    }
                    */
                }
				else if(body.thread_radio_serial_port == null && this.start_thread_radio_wizard_button_el){
                	this.start_thread_radio_wizard_button_el.classList.remove('extension-matter-adapter-hidden');
                }

                if(typeof body.missing_vendor_id == 'boolean' && typeof body.should_start_otbr == 'boolean'){
                    const starting_info_el = this.view.querySelector('#extension-matter-adapter-still-starting-info');
                    if(starting_info_el){
                        if(this.debug){
                            console.log("matter debug:  starting_info: \n", JSON.stringify(starting_info,null,2),"\n");
                        }
                        starting_info_el.innerHTML = '';
                        
                        if(this.debug){
                            console.log("matter debug: starting_info['Matter starting in']: ", typeof starting_info['Matter starting in'], starting_info['Matter starting in']);
                        }

                        for (const [key,value] of Object.entries(starting_info)) {
                        
                            const starting_item_el = document.createElement('div');
                            starting_item_el.classList.add('extension-matter-adapter-flex-between');
                            starting_item_el.innerHTML = '<span>' + key + '</span><span>' + value + '</span>';

                            if(key.endsWith(' starting') && value == false){
                                starting_item_el.classList.add('extension-matter-adapter-hidden');
                                /*
                                starting_item_el.classList.add('extension-matter-adapter-starting-checklist-item-irrelevant');
                                starting_item_el.classList.add('extension-matter-adapter-show-if-developer');
                                */
                            }

                            else if(key == 'Matter starting in'){
                                //console.warn("key = Matter starting in.  value: ", value);
                                starting_item_el.classList.add('extension-matter-adapter-show-if-developer');
                                starting_item_el.classList.add('extension-matter-adapter-starting-checklist-item-irrelevant');
                                
                                if(value == 0){
                                    continue
                                }
                                else{
                                    starting_item_el.innerHTML = '<span>' + key + '</span><span>' + value + ' seconds</span>';
                                }
                            }
                            else if(starting_info['Thread radio detected'] == false && key.startsWith('Thread ')){
                                starting_item_el.classList.add('extension-matter-adapter-starting-checklist-item-irrelevant');
                            }
                            else if(typeof value == 'string'){
                                starting_item_el.classList.add('extension-matter-adapter-starting-checklist-item-done');
                                starting_item_el.classList.add('extension-matter-adapter-show-if-developer');
                            }
                            else if(typeof value == 'boolean' && value == true){
                                starting_item_el.classList.add('extension-matter-adapter-starting-checklist-item-done');
                            }
                            starting_info_el.appendChild(starting_item_el);
                        }

                    }
                }
                
				
            }
            catch(err){
                console.error("matter adapter: parse_body: caught error parsing matter response: ", err);
            }
    	}
	
	
    
        // Show pairing page, triggered by opening the pairing page, or pressing the retry button if pairing failed
        show_pairing_page(){
            
            if(this.debug){
                console.log("matter debug: in show_pairing_page");
            }
            
			this.reset_pairing();
			
			this.generate_qr();
			
			if(!this.second_page_el){
				this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
			}

            this.view.classList.remove('extension-matter-adapter-busy-pairing');
            this.view.classList.remove('extension-matter-adapter-pairing-done');
            
			
            // Reset elements to start position
            
			//this.second_page_el.classList.add('extension-matter-adapter-pairing-questioning');
            //this.second_page_el.classList.remove('extension-matter-adapter-pairing-normal');
            this.second_page_el.classList.remove('extension-matter-adapter-pairing-questioning');
            this.second_page_el.classList.add('extension-matter-adapter-pairing-normal');
			this.second_page_el.classList.remove('extension-matter-adapter-pairing-network');
            this.second_page_el.classList.remove('extension-matter-adapter-busy-pairing');
			this.view.querySelector('#extension-matter-adapter-pairing-qr-choose-scanner-area').classList.remove('extension-matter-adapter-hidden');
			this.view.querySelector('#extension-matter-adapter-pairing-start-area').classList.add('extension-matter-adapter-hidden');
		    this.view.querySelector('#extension-matter-adapter-pairing-step-qr').classList.remove('extension-matter-adapter-hidden');
            this.view.querySelector('#extension-matter-adapter-save-manual-input-pairing-code-button').classList.remove('extension-matter-adapter-hidden');
            this.view.querySelector('#extension-matter-adapter-pairing-failed-hint').classList.add('extension-matter-adapter-hidden');
            this.view.querySelector('#extension-matter-adapter-pairing-success-hint').classList.add('extension-matter-adapter-hidden');
			
			if(this.old_pairing_codes_count){
				this.view.querySelector('#extension-matter-adapter-pairing-use-old-scanned-code').classList.remove('extension-matter-adapter-hidden');
			}
			
			
			let old_pairing_code = localStorage.getItem('extension-matter-adapter-last-pairing-code');
			if(typeof old_pairing_code == 'string' && old_pairing_code.startsWith('MT')){
				if(this.debug){
					console.log("matter debug: spotted pairing code in local storage: ", old_pairing_code);
				}
				if(old_pairing_code.indexOf('----|----') != -1){
					let old_code_storage_time = old_pairing_code.split('----|----')[1];
					old_code_storage_time = parseInt(old_code_storage_time);
					//console.log("old_code_storage_time: ", old_code_storage_time);
					
					const few_hours_ago = Date.now() - 14400000;
					//console.log("two hours ago: ", two_hours_ago);
					
					if(old_code_storage_time > few_hours_ago){
						this.view.querySelector('#extension-matter-adapter-pairing-code-input').value = old_pairing_code.split('----|----')[0];
						this.view.querySelector('#extension-matter-adapter-pairing-use-previously-scanned-code').classList.remove('extension-matter-adapter-hidden');
						if(this.debug){
							console.log("restored recent pairing code: ", this.view.querySelector('#extension-matter-adapter-pairing-code-input').value);
						}
					}
					else{
						if(this.debug){
							console.log("matter debug: pairing code in local storage was too old, deleting it");
						}
						this.view.querySelector('#extension-matter-adapter-pairing-use-previously-scanned-code').classList.add('extension-matter-adapter-hidden');
						localStorage.removeItem('extension-matter-adapter-last-pairing-code');
					}
				}
			}
			
        }
    
    

        // is called once every few seconds by poll_interval to see if the opened scanning window has found a pairing code
        pairing_poll(){
            if(this.debug){
                console.log("matter debug: in pairing_poll.  this.busy_pairing, this.busy_polling_counter, this.total_busy_polling_counter: ", this.busy_pairing, this.busy_polling_counter, this.total_busy_polling_counter);
            }
			
            if(this.busy_polling_counter > 13){
                this.busy_polling_counter = 0;
                if(this.debug){
                    console.log("matter debug: letting a new polling attempt through");
                }
            }
			
			if(this.busy_polling_counter == 0 && location.pathname == "/extensions/matter-adapter"){
                
				window.API.postJson(
					`/extensions/${this.id}/api/ajax`,
					{'action':'poll','uuid':this.uuid}
            
				).then((body) => {
	                if(this.debug){
	                    console.log("matter debug: poll response: ", body);
	                }
					
                
                    if(typeof body.discovered != 'undefined'){
                        try{
                            if(this.debug){
                                console.log("matter debug: poll: body.discovered: ", body.discovered);
                            }
                        }
                        catch(err){
                            console.error("matter adapter: poll: caught error handling body.discovered: ", err);
                        }
	                }

					if(!this.second_page_el){
						this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
					}

                    if(typeof body.busy_discovering == 'boolean'){
	                    this.busy_discovering = body.busy_discovering;
                        if(this.second_page_el){
                            if(this.busy_discovering){
                                this.view.querySelector('#extension-matter-adapter-content-container').classList.add('extension-matter-adapter-busy-discovering');
                            }
                            else{
                                this.view.querySelector('#extension-matter-adapter-content-container').classList.remove('extension-matter-adapter-busy-discovering');
                            }
                        }
	                }
					
				
	                if(typeof body.busy_updating_certificates == 'boolean'){
						const need_certificates_update_el = this.view.querySelector('#extension-matter-adapter-certificates-need-update');
						const updating_certificates_el = this.view.querySelector('#extension-matter-adapter-busy-updating-certificates');
	                    if(need_certificates_update_el && updating_certificates_el){
							if(body.busy_updating_certificates == true){
		                        updating_certificates_el.classList.remove('extension-matter-adapter-hidden');
								need_certificates_update_el.classList.add('extension-matter-adapter-hidden');
		                        if(this.debug){
		                            console.log("matter debug: busy updating certificates");
		                        }
							}
		                    else{
		                        updating_certificates_el.classList.add('extension-matter-adapter-hidden');
								if(typeof body.certificates_updated == 'boolean'){
				                    if(body.certificates_updated){
				                        need_certificates_update_el.classList.add('extension-matter-adapter-hidden');
				                    }
				                    else{
				                        need_certificates_update_el.classList.remove('extension-matter-adapter-hidden');
				                    }
				                }
		                    }
	                    }
	                }
				
					if(typeof body.decoded_pairing_code != 'undefined'){
						if(this.debug){
                            console.log("matter debug: body.decoded_pairing_code: ", body.decoded_pairing_code);
						}
						if(Array.isArray(body.decoded_pairing_code)){
							for(let l = 0; l < body.decoded_pairing_code.length; l++){
    							if(this.debug){
                                    console.log("matter debug: decoded pairing code line: ", body.decoded_pairing_code[l]);
								}
							}
						}
						
					}
				
                
	                /*
	                if(typeof body.discovered != 'undefined' && this.busy_discovering == false){
	                    this.discovered = body.discovered;
	                    this.list_discovered_devices();
	                }
	                */
                
	                if(typeof body.nodez != 'undefined'){
	                    if(body.nodez.length > this.initial_nodez_count){
                            this.nodez = body.nodez;
	                        if(this.debug){
								console.log("matter debug: THE DEVICE LIST IS LONGER NOW, PAIRING MUST HAVE SUCCEEDED");
							}
                            /*
	                        this.view.querySelector('#extension-matter-adapter-second-page').classList.remove('extension-matter-adapter-busy-pairing');
							this.view.classList.add('extension-matter-adapter-pairing-done');
                            const succes_hint_el = this.view.querySelector('#extension-matter-adapter-pairing-success-hint');
	                       	if(succes_hint_el){
	                       		succes_hint_el.classList.remove('extension-matter-adapter-hidden');
								succes_hint_el.scrollIntoView({'block':'center','behavior':'smooth'});
	                       	}
							const pairing_start_area_el = this.view.querySelector('#extension-matter-adapter-pairing-start-area');
							if(pairing_start_area_el){
								pairing_start_area_el.classList.add('extension-matter-adapter-busy-pairing');
							}
                            */
							
						    
	                    }
	                    
	                    //this.regenenerate_items();
	                }
                
	                if(typeof body.nodes != 'undefined'){
                        if(this.debug){
                            console.warn("matter debug: parse_body: setting body.nodes to this.nodez");
                        }
	                    this.nodez = body.nodes;
	                    //this.regenenerate_items();
	                }
	                if(typeof body.pairing_code == 'string'){
	                    if(body.pairing_code.startsWith('MT:')){
	                        if(this.debug){
	                            console.log("matter debug: GOT A GOOD PAIRING CODE: ", body.pairing_code);
	                        }
	                        this.pairing_code = body.pairing_code;
                        
	                        this.view.querySelector('#extension-matter-adapter-pairing-code-input').value = this.pairing_code;
                        	
							if(this.scan_window){
								if(this.debug){
									console.log("matter debug: closing previously opened scan window");
								}
								this.scan_window.close();
								this.scan_window = null;
							}
						
	                        this.show_pairing_start_area();
							
							localStorage.setItem('extension-matter-adapter-last-pairing-code', this.pairing_code + '----|----' + Date.now() );
	                    
						}
	                    else{
	                        if(this.debug){
	                            //console.log("pairing code did not start with MT: yet: ", this.pairing_code);
	                        }
	                    }
                    
	                    //this.regenenerate_items();
	                }
                
	                // PAIRING FAILED?
	                if(typeof body.pairing_failed == 'boolean' && typeof body.busy_pairing == 'boolean'){
						
						if(body.pairing_failed){
							
                            if(body.busy_pairing == false && this.busy_pairing == true){
                                this.view.classList.add('extension-matter-adapter-pairing-done');

                                if(this.debug){
	                                console.log("matter debug: MATTER PAIRING FAILED");
	                            }
								
                                if(this.second_page_el){
                                    if(this.second_page_el.classList.contains('extension-matter-adapter-busy-pairing')){
                                        this.second_page_el.classList.remove('extension-matter-adapter-busy-pairing');
                                        this.view.querySelector('#extension-matter-adapter-pairing-failed-hint').classList.remove('extension-matter-adapter-hidden');
                                    }
                                }
								
	                            try{
									if(window.matter_adapter_poll_interval){
										clearInterval(window.matter_adapter_poll_interval);
										this.total_busy_polling_counter = 0;
									}
	                                window.matter_adapter_poll_interval = null;
	                			}
	                			catch(e){
	                				//console.log("no interval to clear? ", e);
	                			}
                            }

						}
	                    
	                    //this.regenenerate_items();
	                }


                    if(typeof body.busy_pairing == 'boolean'){
						if(body.busy_pairing != this.busy_pairing){
							console.warn("PAIRING STATE CHANGED from,to:", this.busy_pairing, body.busy_pairing);
						}
	                    this.busy_pairing = body.busy_pairing;
						if(this.debug){
                            console.log("matter debug: pairing_poll: this.busy_pairing is now: ", this.busy_pairing);
						}
						if(this.second_page_el){
		                    if(this.busy_pairing){
		                        this.view.classList.add('extension-matter-adapter-busy-pairing');
		                    }
		                    else{
		                        this.view.classList.remove('extension-matter-adapter-busy-pairing');
		                    }
						}
						else{
							console.error("matter adapter: could not find #extension-matter-adapter-second-page");
						}
	                    
	                }
					
					
					this.busy_polling_counter = 0;
                
				}).catch((err) => {
	                //this.busy_pairing = false;
					this.busy_polling_counter = 0;
					if(this.debug){
                        console.error("matter debug: caught pairing poll error: ", err);
					}
	                //this.view.querySelector('#extension-matter-adapter-start-normal-pairing-button').classList.remove('extension-matter-adapter-faded');
				});
                
				
				this.busy_polling_counter++;
				
            }
            
			this.total_busy_polling_counter++;
			if(this.total_busy_polling_counter > 120){ // 10 minutes
				this.flash_message("Scanning the QR code took more than 2 minutes. Stopping pairing.");
				this.show_pairing_page();
			}
        }
        
        
        
        // Reveal the div with the actual normal pairing button
        show_pairing_start_area(){
            if(this.debug){
                console.log("matter debug: in show_pairing_start_area");
            }
            if(this.pairing_code != ""){
                if(this.debug){
                    console.log("matter debug: pairing code is available. Showing pairing start area.");
                }
				
	            if (this.current_stream) {
	              this.current_stream.getTracks().forEach(track => track.stop());
	              this.current_stream = null;
	            }
                
                if(!this.pairing_code.startsWith('MT:')){
                    if(this.pairing_code.indexOf('MT%3A') != -1){
                        this.pairing_code = 'MT:' + this.pairing_code.split('MT%3A')[1];
                    }
                }

				if(this.pairing_code.startsWith('MT:')){
                    this.view.querySelector('#extension-matter-adapter-pairing-start-area-vendor-name').textContent = this.get_vendor_from_mt_code(this.pairing_code);
                }
                else{
                    this.view.querySelector('#extension-matter-adapter-pairing-start-area-vendor-name').textContent = '';
                }
				
				
                this.view.querySelector('#extension-matter-adapter-pairing-start-area').classList.remove('extension-matter-adapter-hidden');
                this.view.querySelector('#extension-matter-adapter-pairing-step-qr').classList.add('extension-matter-adapter-hidden');
                this.view.querySelector('#extension-matter-adapter-pairing-start-area-pairing-code').innerText = this.pairing_code;
            
				if(window.matter_adapter_poll_interval){
					clearInterval(window.matter_adapter_poll_interval);
					this.total_busy_polling_counter = 0;
				}
	            window.matter_adapter_poll_interval = null;
			}
            else{
                if(this.debug){
                    console.warn("matter debug: WiFi credentials and pairing code are NOT both available yet. Not revealing pairing start area.");
                }
            }
			
        }
        
		
		reset_pairing(){

            if(this.debug){
                console.log("matter debug: in reset_pairing");
            }

            this.busy_discovering = false;
            this.busy_pairing = false;
			this.busy_polling_counter = 0;
			this.total_busy_polling_counter = 0;
			this.pairing_phase = 0;
			this.pairing_attempts = 10;
            this.busy_entering_wifi_credentials = false;
			
			
            try{
				if(window.matter_adapter_poll_interval){
					clearInterval(window.matter_adapter_poll_interval);
				}
				
                window.matter_adapter_poll_interval = null;
			}
			catch(e){
				//console.log("no interval to clear? ", e);
			} 
            
            //document.getElementById("extension-matter-adapter-content-container").scrollTop = 0;
            this.view.scrollTop = 0;

            // Undo the iphone fix, so that the main menu button is clickable again
            this.view.style.zIndex = 'auto';
        
            this.get_init_data(); // repopulate the main page
        
            if (this.current_stream) {
              this.current_stream.getTracks().forEach(track => track.stop());
              this.current_stream = null;
            }
	
			if(this.scan_window){
				console.log("matter adapter: closing previously opened scan window");
				this.scan_window.close();
				this.scan_window = null;
			}
    
            window.API.postJson(
				`/extensions/${this.id}/api/ajax`,
				{'action':'reset_pairing'}
			).then((body) => { 
				if(this.debug){
                    console.log("matter-adapter debug: reset pairing done");
                }
                //this.busy_pairing = false;
			}).catch((err) => {
                //this.busy_pairing = false;
				if(this.debug){
                    console.error("matter-adapter debug: caught error making reset pairing request: ", err);
                }
			});
			
			const pairing_progress_message_el = this.view.querySelector('#extension-matter-adapter-pairing-progress-message');
			if(pairing_progress_message_el){
				pairing_progress_message_el.textContent = '';
				this.view.querySelector('#extension-matter-adapter-pairing-attempt').textContent = 0;
			}
			
			if(!this.second_page_el){
				this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
			}
            this.view.querySelector('#extension-matter-adapter-pairing-start-area').classList.remove('extension-matter-adapter-hidden');
            this.view.classList.remove('extension-matter-adapter-busy-pairing');
            this.view.classList.remove('extension-matter-adapter-pairing-done');
		}
		
		
		
		
		
		
        
    
    
    
		//
		//  REGENERATE ITEMS
		//
	
		regenerate_items(){
			try {
				
				// Used for debugging
				//if(this.stop_regenerating){
				//	return
				//}
				
				if(this.debug){
                    console.log("matter debug: in regenerating_items.  this.nodez: ", this.nodez);
                }
				
				const list = this.view.querySelector('#extension-matter-adapter-paired-devices-list');
				if(!list){
                    if(this.debug){
						console.error('matter adapter: Error, target list element does not exist');
					}
				    return;
				}
				
                /*
                if(this.debug && list.innerHTML != ''){
                    if(this.debug){
						console.warn('matter adapter: DEBUG, so not re-rendering the nodes list');
					}
                    return
                }
                */
				
				const original = this.view.querySelector('#extension-matter-adapter-original-item');
			    //console.log("original: ", original);
                
			    // Since each item has a name, here we're sorting the list based on that name first
				//this.all_things.sort((a, b) => (a.title.toLowerCase() > b.title.toLowerCase()) ? 1 : -1)
                //this.title_lookup_table.sort((a, b) => (a.toLowerCase() > b.toLowerCase()) ? 1 : -1)
                
                
				
				//list.innerHTML = "";
		        
				if(this.no_devices_hint_el_removed == false){
					if(Object.keys(this.nodez).length){
						const no_devices_hint_el = this.view.querySelector('#extension-matter-adapter-no-devices-yet-hint');
						if(no_devices_hint_el){
							no_devices_hint_el.remove();
							this.no_devices_hint_el_removed = true;
						}
					}
					else{
						const no_devices_hint_el = this.view.querySelector('#extension-matter-adapter-no-devices-yet-hint');
						if(no_devices_hint_el){
							no_devices_hint_el.classList.remove('extension-matter-adapter-hidden');
						}
					}
				}
				
				// Loop over all things
				for( let thing_id in this.nodez ){
					
    				try{
                        let title = 'Device';
                        if(typeof this.title_lookup_table[thing_id] != 'undefined'){
                            title = this.title_lookup_table[thing_id];
                        }
						
						let brand_new_item = false;
    					//let thing_id = things[key]['href'].substr(things[key]['href'].lastIndexOf('/') + 1);
                        //console.log("thing_id: ", thing_id);
                        //this.title_lookup_table[thing_id] = thing_title;
                        
                        
                        let item_data = this.nodez[thing_id];
                        if(this.debug && location.pathname == '/extensions/matter-adapter'){
                            console.log("matter debug:  thing_id,item_data: ", thing_id, item_data); // device_id
                        }

						if(typeof item_data['node_id'] == 'undefined'){
							if(typeof thing_id == 'string' && thing_id.indexOf('matter-') != -1){
								item_data['node_id'] = parseInt(thing_id.replace('matter-'));
							}
							else{
								if(this.debug){
									console.error("matter debug: regenerate_items: skipping, missing node_id in item data: ", item_data);
								}
								continue
							}
						}
                    	const my_node_id = item_data['node_id']
					
						let clone = list.querySelector('#extension-matter-adapter-item-' + thing_id);
						
						if(!clone){
							if(this.debug && location.pathname == '/extensions/matter-adapter'){
		                        console.log("matter debug: regenerate_items: creating new item for thing_id: ", thing_id );
			                    console.log("matter debug: regenerate_items: sorted title_lookup_table: ", this.title_lookup_table);
			                }
							clone = original.cloneNode(true);
							clone.setAttribute('id','extension-matter-adapter-item-' + thing_id);
							brand_new_item = true;
						}

                        try{
                            if(typeof this.reconnected_devices[thing_id] != 'undefined'){
                                clone.classList.add('extension-matter-adapter-item-reconnected');
                            }
                        }
                        catch(err){
                            if(this.debug){
                                console.error("matter debug: regenerate_items: caught error checking if thing_id is in self.reconnected_devices: ", err);
                            }
                        }
					
    					//var clone = original.cloneNode(true);
    					//clone.removeAttribute('id');
    					//if(this.debug){
                            //console.log("clone: ", clone);
						//}
                    
                        
                        /*
    					// Generate a somewhat fancy icon
                        try{
    						//console.log("item_data['model_id'] = " + item_data['model_id']);
    						if(typeof item_data['vendor_name'] != "undefined"){
    							var icon_name = item_data['vendor_name'].toLowerCase();
                                //console.log("vendor name: " + icon_name);
    							if(icon_name.toLowerCase() == "ikea"){
    								icon_name = "IKEA";
    							}
    							else if(icon_name.toLowerCase() == "ge"){
    								icon_name = "GE";
    							}
    							else if(icon_name.toLowerCase().includes("xiaomi")){
    								icon_name = "MI";
    							}
    							else if(icon_name.toLowerCase().includes("bitron")){
    								icon_name = "Bitron";
    							}
    							else if(icon_name.toLowerCase().includes("tuya")){
    								icon_name = "tuya";
    							}
    							else if(icon_name.toLowerCase().includes("yale")){
    								icon_name = "Yale";
    							}
    							else if(icon_name.toLowerCase().includes("gledopto")){
    								icon_name = "GLEDOPTO";
    							}
    							else if(icon_name.toLowerCase().includes("philips")){
    								icon_name = "PHILIPS";
    							}
    							else if(icon_name.toLowerCase().includes("osram")){
    								icon_name = "OSRAM";
    							}
    							else if(icon_name.toLowerCase().includes("lidl")){
    								icon_name = "LIDL";
    							}
    							else if(icon_name.toLowerCase().includes("legrand")){
    								icon_name = "legrand";
    							}
    							else if(icon_name.toLowerCase().includes("innr")){
    								icon_name = "innr";
    							}
    							else if(icon_name.toLowerCase().includes("immax")){
    								icon_name = "Immax";
    							}
    							else if(icon_name.toLowerCase().includes("hornbach")){
    								icon_name = "HORNBACH";
    							}
    							else if(icon_name.toLowerCase().includes("smart") && icon_name.toLowerCase().includes("smart")){
    								icon_name = "ECOSMART";
    							}
    							else if(icon_name.toLowerCase().includes("develco")){
    								icon_name = "DEVELCO";
    							}
    							else if(icon_name.toLowerCase().includes("centralite")){
    								icon_name = "Centralite";
    							}
    							else if(icon_name.toLowerCase().includes("aurora")){
    								icon_name = "AURORA";
    							}
    							else{
                                    //console.log("No nice icon for this brand yet");
    								//icon_name = 'Unknown';
    							}
						
    							var s = document.createElement("div");
    							var t = document.createTextNode( icon_name );
    							icon_name = icon_name.toLowerCase().replace(/ /g, '-');
    							const class_name = 'extension-matter-adapter-icon-' + icon_name;
							
    							s.appendChild(t);
    							s.classList.add(class_name);                   
    							clone.querySelector('.extension-matter-adapter-item-icon').appendChild(s);
    						}

    					}
    					catch(e){
    						console.error("error adding icon: ", e);
    					}	
					    */
					    



                        // CANCEL AND START UPDATE BUTTONS

                        

                        const start_update_button = clone.querySelector('.extension-matter-adapter-overlay-start-update-button');
                        if(!start_update_button.getAttribute('data-node_id')){

                            const cancel_update_button = clone.querySelector('.extension-matter-adapter-overlay-cancel-update-button');
                            cancel_update_button.addEventListener('click', () => {
                                if(this.debug){
                                    console.log("matter debug: regenerate_items: cancel update button has been clicked.  my_node_id: ", my_node_id);
                                }
                                let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
                                if(item_el){
                                    item_el.classList.remove("extension-matter-adapter-update");
                                }
                                
                                //clone.classList.remove("extension-matter-adapter-update");
                            });
                            
                            
                            start_update_button.dataset.node_id = item_data['node_id'];
                            start_update_button.addEventListener('click', (event) => {
                                if(this.debug){
                                    console.log("matter debug: regenerate_items: clicked on start update button.  my_node_id: ", my_node_id);
                                }
                                //console.log("- node_id:" + item_data['node_id']);
                                //console.log("data attribute: ", event.target.dataset);
                                //console.log("data attribute: ", event.target.dataset.node_id);
                
                                let target_software_version = null;
                                let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
                                if(item_el){
                                    target_software_version = item_el.getAttribute('data-latest-firmware-version');
                                    if(typeof target_software_version == 'string'){
                                        target_software_version = parseInt(target_software_version);
                                        console.log("UPDATE: target_software_version: ", target_software_version);
                                    }
                                }
                                
                                if(typeof target_software_version == 'number'){
                                    item_el.classList.remove("extension-matter-adapter-update");
                                    item_el.classList.add("extension-matter-adapter-updating");
                    
                                    //setTimeout(() => hideBtn(0), 1000);
                    
                                    //setTimeout(function(){ 
                                    //	parent3.classList.remove("updating");
                                    //}, 600000); // after 10 minutes, remove updating styling no matter what
                    
                    
                                    // Disable all update buttons if one has been clicked
                                    var update_buttons = document.getElementsByClassName("extension-matter-adapter-item-update-button");
                                    for(var i = 0; i < update_buttons.length; i++)
                                    {
                                        update_buttons[i].disabled = true;
                                    }
                                    //pre.innerText = "Please wait 10 minutes before you start another update!";
                                    
                                    if(this.debug){
                                        console.warn("matter debug: regenerate_items: calling update_node with:  my_node_id,target_software_version: ", my_node_id, target_software_version);
                                    }
                                    
                                    
                                    // Send node_update request to backend
                                    window.API.postJson(
                                        `/extensions/${this.id}/api/ajax`,
                                        {'action':'update_node','node_id':my_node_id, 'software_version':target_software_version}

                                    ).then((body) => { 
                                        if(this.debug){
                                            console.log("matter debug: regenerate_items: update_node response.  node_id,body: ", my_node_id, body);
                                        }
                                        if(typeof body['state'] == 'boolean' && body['state'] == true){
                                            this.updating_firmware = true;
                                            this.flash_message("Succesfully requested firmware update");
                                        }
                                        

                                    }).catch((err) => {
                                        if(this.debug){
                                            console.error("matter debug: regenerate_items: caught error calling update_node: ", err);
                                        }
                                    });
                                }
                            });
                        }
                        /*
                        else{
                            if(this.debug){
                                console.warn("matter debug: regenerate_items: almost added another click event listener to update button!");
                            }
                        }
                        */
                        

                        





                        
                        // Insert data into item
                    
    					try{
                            // Create big title
							
							let link_title_span_el = clone.querySelector('.extension-matter-adapter-item-title');
							
							if(!link_title_span_el){
	    						
	                            // Add title if it could be found
	                            try{
		    						var a_el = document.createElement("a");
		    						a_el.setAttribute("href", "/things/" + thing_id);
									

	                                let title_span = document.createElement("span");
	                                title_span.classList.add('extension-matter-adapter-item-title');
                                    title_span.classList.add('text-button');
                            		title_span.textContent = title;
	                                a_el.appendChild(title_span);
	                                clone.querySelector('.extension-matter-adapter-item-title-wrapper').appendChild(a_el);
                                
	                            }
	                            catch(e){
	                                if(this.debug){
										console.error("matter debug: regenerate_items: caught error adding thing title to clone: ", e);
									}
	                            }
							}
							else if(link_title_span_el.textContent != title){
								link_title_span_el.textContent = title;
							}
								
							

                                
                            
    						
                        
                            //var desc_span = document.createElement("span");
                            //desc_span.classList.add('extension-matter-adapter-item-description');
                    
                            //var desc_text = document.createTextNode( item_data['product_name'] );
                            //desc_span.appendChild(desc_text);
                            //clone.querySelectorAll('.extension-matter-adapter-description' )[0].appendChild(title_span);
                            //a.appendChild(desc_span);
    						try{
                                if(typeof item_data['node_id'] != 'undefined'){
									const node_id_el = clone.querySelector('.extension-matter-adapter-item-node-id');
									if(node_id_el && node_id_el.textContent != item_data['node_id']){
										node_id_el.textContent = item_data['node_id'];
									}
								}

								if(typeof item_data['vendor_name'] == 'string'){
									const vendor_name_el = clone.querySelector('.extension-matter-adapter-item-vendor-name');
									if(vendor_name_el && vendor_name_el.textContent != item_data['vendor_name']){
										vendor_name_el.textContent = item_data['vendor_name'];
									}
								}
                                if(typeof item_data['product_name'] == 'string'){
									const product_name_el = clone.querySelector('.extension-matter-adapter-item-product-name');
									if(product_name_el && product_name_el.textContent != item_data['product_name']){
										product_name_el.textContent = item_data['product_name'];
									}
								}

                                if(typeof item_data['network_interface_types'] != 'undefined'){
                                    if(this.debug){
                                        console.log("matter debug: node network_interface_types: ", item_data['network_interface_types']);
                                    }
                                    const network_types_container_el = clone.querySelector('.extension-matter-adapter-item-network-type');
                                    if(network_types_container_el){
                                        for( let ni = 0; ni < item_data['network_interface_types'].length; ni++){
                                            let network_interface_icon_el = network_types_container_el.querySelector('.extension-matter-adapter-item-network-type-' + item_data['network_interface_types'][ni]);
                                            if(!network_interface_icon_el){

                                                network_interface_icon_el = document.createElement('img');
                                                network_interface_icon_el.classList.add('extension-matter-adapter-item-network-type-' + item_data['network_interface_types'][ni]);
                                                network_interface_icon_el.setAttribute('alt',item_data['network_interface_types'][ni] + ' icon');
                                                network_interface_icon_el.setAttribute('title', 'Matter over ' + item_data['network_interface_types'][ni]);

                                                if(item_data['network_interface_types'][ni] == 'Thread'){
                                                    network_interface_icon_el.src = '/extensions/matter-adapter/images/candle_thread_logo.svg';
                                                    network_types_container_el.appendChild(network_interface_icon_el);
                                                }
                                                else if(item_data['network_interface_types'][ni] == 'WiFi'){
                                                    network_interface_icon_el.src = '/images/wifi.svg';
                                                    network_types_container_el.appendChild(network_interface_icon_el);
                                                }
                                            }
                                        }
                                    }
                                    //clone.classList.add('extension-matter-adapter-item-network-type-' + item_data['network_interface_type'].toLowerCase())
                                }
                                else{
                                    if(this.debug){
                                        console.warn("matter debug: no network_interface_type in item_data: ", item_data)
                                    }
                                }

                                
                            }
                            catch(err){
								if(this.debug){
	                                console.error("matter debug: regenerate_items: caught error setting vendor or product name: ", err);
									console.log("matter debug: regenerate_items: - item_data: ", item_data);
								}
                                
                            }
                            
                            /*
                            // Add MAC address link
    						var s = document.createElement("a");
    						//s.classList.add('extension-matter-adapter-matter-id');  
    						s.setAttribute("href", "/things/matter-" + item_data['node_id']);              
    						var t = document.createTextNode( item_data['node_id'] );
    						s.appendChild(t);                                   
    						clone.querySelectorAll('.extension-matter-adapter-matter-id' )[0].appendChild(s);
						    */
                            


                            // IP addresses
                            if(typeof item_data['ip_addresses'] != "undefined"){
                                const ip_addresses_el = clone.querySelector('.extension-matter-adapter-item-ip-addresses');
                                if(ip_addresses_el.innerHTML == ''){
									if(this.debug && location.pathname == '/extensions/matter-adapter'){
	                                    console.log("matter debug: regenerate_items:  ip_addresses: ", item_data['ip_addresses']);
	                                }
                                    for(let ipi = 0; ipi < item_data['ip_addresses'].length; ipi++){
                                        if(this.kiosk){
                                            const s = document.createElement("span");
									        s.textContent = item_data['ip_addresses'][ipi];
                                            ip_addresses_el.appendChild(s);
                                        }
                                        else{
                                            const a_el = document.createElement("a");
                                            if(item_data['ip_addresses'][ipi].indexOf('.') != -1){
                                                a_el.setAttribute('href','http://' + item_data['ip_addresses'][ipi]);
                                            }
                                            else{
                                                a_el.setAttribute('href','http://[' + item_data['ip_addresses'][ipi] + ']');
                                            }
                                            a_el.setAttribute('target','_blank');
                                            a_el.setAttribute('rel','norefferer');
									        a_el.textContent = item_data['ip_addresses'][ipi];
                                            ip_addresses_el.appendChild(a_el);
                                        }
                                    }
                                }
    						}

                            // Add firmware version
    						if(typeof item_data['software_version'] != "undefined"){
                                if(clone.querySelector('.extension-matter-adapter-item-software-version' ).innerHTML == ''){
									if(this.debug && location.pathname == '/extensions/matter-adapter'){
	                                    console.log("matter debug: regenerate_items:  software version: ", item_data['software_version']);
	                                }
	                                //this.flash_message(item_data['software_version']);
	    							const s = document.createElement("span");
									s.textContent = item_data['software_version'];
	    							clone.querySelector('.extension-matter-adapter-item-software-version').appendChild(s);
                                }
    						}
                            // Add hardware revision
    						if(typeof item_data['hardware_version'] != "undefined"){
    							if(clone.querySelector('.extension-matter-adapter-item-hardware-version' ).innerHTML == ''){
									const s = document.createElement("span");
									s.textContent = item_data['hardware_version'];                   
	    							clone.querySelector('.extension-matter-adapter-item-hardware-version').appendChild(s);
								}
    						}
						











                            if(typeof item_data['update'] != "undefined"){
                                if(typeof item_data['update']['result'] != "undefined" && typeof item_data['last_update_check_timestamp'] == 'number'){
                                    const line3_el = clone.querySelector('.extension-matter-adapter-line3');
                                    if(line3_el){
                                        const week_ago_timestamp = Math.round(Date.now() / 1000) - (38400 * 7);
                                        //console.log("week_ago_timestamp: ", week_ago_timestamp);
                                        //console.log("last_update_check_timestamp: ", item_data['update']['last_update_check_timestamp']);
                                        if(item_data['last_update_check_timestamp'] > week_ago_timestamp){ // 7 days
                                            if(this.debug && location.pathname == '/extensions/matter-adapter'){
                                                console.log("matter debug: regenerate_items: regenerate_items: recent update info is available: ", item_data['update']);
                                            }

                                            if(item_data['update']['result'] == null){
                                                line3_el.innerHTML = '<div class="extension-matter-adapter-item-no-update-container">No update available</div>';
                                            }
                                            else{
                                                line3_el.innerHTML = '';
                                                /*
                                                {
                                                    "vid": 4476,
                                                    "pid": 32775,
                                                    "software_version": 16842756,
                                                    "software_version_string": "1.1.4",
                                                    "firmware_information": "",
                                                    "min_applicable_software_version": 16777225,
                                                    "max_applicable_software_version": 16842755,
                                                    "release_notes_url": "",
                                                    "update_source": "main-net-dcl"
                                                } 
                                                */

                                                if(typeof item_data['update']['result']['software_version_string'] == 'string' && item_data['software_version'] == item_data['update']['result']['software_version_string']){
                                                    if(this.debug && location.pathname == '/extensions/matter-adapter'){
                                                        console.log("matter debug: OK, device is (now) running the latest firmware");
                                                    }
                                                    line3_el.innerHTML = '<span class="extension-matter-adapter-item-no-update-container extension-matter-adapter-green-bg">Updated succesfully</span>';
                                                }
                                                else{
                                                    const update_button_el = document.createElement('button');
                                                    update_button_el.classList.add('extension-matter-adapter-item-update-button');
                                                    update_button_el.classList.add('text-button');
                                                    
                                                    if(typeof item_data['update']['result']['software_version'] == 'number'){
                                                        
                                                        if(typeof item_data['update']['result']['software_version_string'] == 'string'){
                                                            update_button_el.textContent = 'Update to v' + item_data['update']['result']['software_version_string'];
                                                            //line3_el.innerHTML = '<button class="extension-matter-adapter-item-update-container extension-matter-adapter-item-update-available"> + '</button>';
                                                        }
                                                        else{
                                                            update_button_el.textContent = 'Update';
                                                            //line3_el.innerHTML = '<button class="extension-matter-adapter-item-update-container extension-matter-adapter-item-update-available">Update</button>';
                                                        }

                                                        clone.setAttribute('data-latest-firmware-version', item_data['update']['result']['software_version'])
                                                    }
                                                    

                                                    update_button_el.addEventListener('click', () => {
                                                        //let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
                                                        //item_el.classList.add("extension-matter-adapter-update");
                                                        clone.classList.add("extension-matter-adapter-update");
                                                        
                                                        update_button_el.classList.add('extension-matter-adapter-faded');
                                                        /*
                                                        window.API.postJson(
                                                            `/extensions/${this.id}/api/ajax`,
                                                            {'action':'update_node','node_id':item_data['node_id']}

                                                        ).then((body) => { 
                                                            if(this.debug){
                                                                console.log("matter debug: regenerate_items: response from calling update_node: ", body);
                                                            }
                                                        })
                                                        .catch((err) => {
                                                            if(this.debug){
                                                                console.log("matter debug: regenerate_items:  caught error calling update_node: ", err);
                                                            }
                                                        });
                                                        */
                                                    })
                                                    
                                                    

                                                    /*
                                                    function camelCaseToWords(s) {
                                                        const result = s.replace(/([A-Z])/g, ' $1');
                                                        return result.charAt(0).toUpperCase() + result.slice(1);
                                                    }
                                                    */

                                                    const firmware_update_states = ['Unknown','Idle','Querying','DelayedOnQuery','Downloading','Applying','DelayedOnApply','RollingBack','DelayedOnUserConsent']
                                                    if (typeof item_data['update_state'] == 'number' && item_data['update_state'] >= 0 && item_data['update_state'] < firmware_update_states.length){
                                                        if(item_data['update_state'] > 1){
                                                            const firmware_update_status_el = document.createElement('div');
                                                            firmware_update_status_el.textContent = firmware_update_states[item_data['update_state']].replace(/([A-Z])/g, ' $1');
                                                            firmware_update_status_el.classList.add('extension-matter-adapter-firmware-update-status');
                                                            firmware_update_status_el.classList.add('extension-matter-adapter-sweep');
                                                            line3_el.appendChild(firmware_update_status_el)

                                                            if(item_data['update_state'] == 2 && typeof item_data['update_progress'] == 'number'){
                                                                const download_progress_container_el = document.createElement('div');
                                                                download_progress_container_el.classList.add('extension-matter-adapter-firmware-update-status');
                                                                download_progress_container_el.textContent = item_data['update_progress'] + "% Downloaded";
                                                                line3_el.appendChild(download_progress_container_el);
                                                            }
                                                        }
                                                        else{
                                                            line3_el.appendChild(update_button_el);
                                                        }
                                                    }
                                                    else{
                                                        line3_el.appendChild(update_button_el);
                                                    }
                                                }



                                                


                                            }
                                        }
                                        else{
                                            if(this.debug){
                                                console.log("matter debug: regenerate_items: update info was more than a week old, not adding update button");
                                            }
                                        }
                                    }
                                    
                                }

                            }

                            
						
    					}
    					catch(err){
    						if(this.debug){
                                console.log("matter debug: regenerate_items:  caught error handling Matter device data: " , err);
                            }
    					}
						
                        
                        
                        
    					
    					const show_delete_button = clone.querySelector('.extension-matter-adapter-item-delete-button');
                        if(show_delete_button != null){
							if(!show_delete_button.classList.contains('extension-matter-adapter-listener-added')){
								show_delete_button.classList.add('extension-matter-adapter-listener-added');
								
        						if(this.debug){
									console.log("matter debug: regenerate_items: adding listeners to buttons for thing_id: ", thing_id);
								}
								
								
								// DELETE

                                // Delete cancel button
		                        const delete_cancel_button = clone.querySelector('.extension-matter-adapter-item-delete-cancel-button');
		    					delete_cancel_button.addEventListener('click', (event) => {
		                            if(this.debug){
		                                console.log("matter debug: regenerate_items: delete cancel button clicked");
		                            }
		    						let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
                                    if(item_el){
                                        item_el.classList.remove("extension-matter-adapter-delete");
                                    }
		    						
		                        });

		                        // Delete confirm button
		                        const delete_confirm_button = clone.querySelector('.extension-matter-adapter-item-delete-confirm-button');
		    					delete_confirm_button.addEventListener('click', (event) => {
		                            if(this.debug){
		                                console.log("matter debug: regenerate_items: delete confirm button clicked. my_node_id: ", my_node_id);
		                            }
                        
                                    delete_cancel_button.classList.add('extension-matter-adapter-hidden');
		                            delete_confirm_button.classList.add('extension-matter-adapter-hidden');
                                    
		    						let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
		    						item_el.classList.add("extension-matter-adapter-delete");
		                            item_el.querySelector('.extension-matter-adapter-overlay-delete-text').innerText = "Deleting...";
                        
		                            const local_event = event;
                        
		    						// Ask backend to delete device from Matter fabric
		    						window.API.postJson(
		    							`/extensions/${this.id}/api/ajax`,
		    							{'action':'delete_node','node_id':my_node_id}

		    						).then((body) => { 
		    							if(this.debug){
		                                    console.log("matter debug: regenerate_items: delete matter item reaction: ", body);
		                                    console.log("matter debug: regenerate_items: do event and item exist here?: ", event);
		                                }
		                                if(typeof body.state == 'boolean' && body.state == true){
		                                    this.nodez = body.nodez;
		                                    //let item_el = local_event.currentTarget.closest(".extension-matter-adapter-item");
		                                    if(typeof event.target != 'undefined'){
		                                        //console.log("in delete response, event.target exists");
		                                        const item_el = event.target.closest('.extension-matter-adapter-item');
		                                        //console.log('item_el ', item_el);
		                                        item_el.classList.add("extension-matter-adapter-hidden");
		                                        //console.log("item_el.classList: ", item_el.classList);
		                                    }
                                            this.flash_message('Device deleted successfully');
		                                    if(this.debug){
		                                        console.log("matter debug: regenerate_items: Delete succeeded. Message: ", body.message);
		                                    }
                                
		            						//let item_el_parent = item_el.parentElement;
		            						//item_el_parent.removeChild(item_el);
		                                }
		                                else{
		                                    if(this.debug){
		                                        console.error("matter debug: regenerate_items:  Delete failed. Message: ", body.message);
		                                        this.flash_message("Delete error: " + body.message);
		                                    }
                                            else{
                                                this.flash_message('Failed to delete device');
                                            }
		                                }

		    						}).catch((err) => {
		    							if(this.debug){
		                                    console.error('matter adapter debug: regenerate_items: caught error calling delete_node', err);
		                                    this.flash_message("An error occured during the delete process. Try reloading the page.");
		                                }
		    						});
                        
		    				  	});
                    
                                show_delete_button.addEventListener('click', (event) => {
		                            if(this.debug){
		                                console.log("matter debug: show delete overlay button clicked");
		                            }
		    						let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
									if(item_el){
										item_el.classList.add("extension-matter-adapter-delete");
									}
									else{
										if(this.debug){
                                            console.error("matter debug: regenerate_items: could not find closest parent item");
                                        }
									}

                                    delete_cancel_button.classList.remove('extension-matter-adapter-hidden');
		                            delete_confirm_button.classList.remove('extension-matter-adapter-hidden');
	    						
		    				  	});
		                        
								
								
								
								
								
								
								
								
                        
                    
							    
								
								
								
								
								
		                        // SHARE
                        
		                        // Share Matter device buttons
                        
		                        // Reveal share overlay
		    					const reveal_share_button = clone.querySelector('.extension-matter-adapter-item-reveal-share-button');
								if(reveal_share_button){
			    					reveal_share_button.addEventListener('click', (event) => {
			    						let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
			    						//console.log("item_el: ", item_el);
			                            //console.log(parent3);
			                            item_el.querySelector('.extension-matter-adapter-rule-share-confirm-button').classList.remove('extension-matter-adapter-hidden');
			                            item_el.querySelector('.extension-matter-adapter-share-code').innerText = "Would you like to share this device with another Matter controller?";
			                            item_el.querySelector('.extension-matter-adapter-rule-share-cancel-button').value = 'Cancel'; 
			    						item_el.classList.add("extension-matter-adapter-share");
			    					});
                        
			                        // Cancel share
			    					const cancel_share_button = clone.querySelector('.extension-matter-adapter-rule-share-cancel-button');
			    					cancel_share_button.addEventListener('click', (event) => {
			    						//console.log("cancel share button has been clicked");
			    						let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
			    						item_el.classList.remove("extension-matter-adapter-share");
			    					});
                        
			                        // Confirm share
			    					const confirm_share_button = clone.querySelector('.extension-matter-adapter-rule-share-confirm-button');
			    					confirm_share_button.addEventListener('click', (event) => {
			    						if(this.debug){
			                                console.log("matter debug: regenerate_items: confirm share button has been clicked");
			                            }
			                            confirm_share_button.classList.add('extension-matter-adapter-hidden');
                            
			                            let item_el = event.currentTarget.closest(".extension-matter-adapter-item");
			                            item_el.querySelector('.extension-matter-adapter-rule-share-cancel-button').value = 'Close'; 
			                            item_el.querySelector('.extension-matter-adapter-share-code').innerText = "One moment... ";
                            
			    						// Send new values to backend
			    						window.API.postJson(
			    							`/extensions/${this.id}/api/ajax`,
			    							{'action':'share_node','node_id':my_node_id}
			    						).then((body) => {
			    							if(this.debug){
			                                    console.log("matter debug: regenerate_items: share_node reaction: ", body);
			                                    console.log("matter debug: regenerate_items: item_el in response: ", item_el);
			                                }
			                                if(typeof body.state != 'undefined'){
			                                    if(body['state'] == true){
			                                        if(typeof body.pairing_code != 'undefined'){
			                                            item_el.querySelector('.extension-matter-adapter-share-code').innerText = "Enter this code in the other controller: " + body.pairing_code;
			                                            //item_el.querySelector('.extension-matter-adapter-share-question').classList.add('extension-matter-adapter-hidden');
			                                        }
			                                        //parent3.classList.add(".extension-matter-adapter-hidden");
			                                    }
			                                    else{
			                                        if(this.debug){
			                                            console.error('matter adapter debug: regenerate_items: share failed: ', body.message);
			                                        }
			                                        item_el.querySelector('.extension-matter-adapter-share-code').innerText = body.message;
			                                    }
			                                }
                            
			    						}).catch((err) => {
			    							if(this.debug){
			                                    console.error('matter adapter debug: caught share node error', err);
			                                }
			    						});
                            
			    					});
                        
								}
		    					
                        
		                        // Makes it easier to target each item in the list by giving it a unique class
								// now using ID instead
		                        //clone.classList.add('extension-matter-adapter-item-' + item_data['node_id']);
								
								

                                // REFRESH
                        
		                        // Refresh button (deletes the persistent data for 1 thing)
		    					const refresh_button = clone.querySelector('.extension-matter-adapter-item-refresh-button');
								if(refresh_button){
			    					refresh_button.addEventListener('click', () => {
                                        if(this.debug){
                                            console.log("matter debug: calling refresh_node with my_node_id: ", my_node_id);
                                        }
                                        window.API.postJson(
			    							`/extensions/${this.id}/api/ajax`,
			    							{'action':'refresh_node', 'node_id':my_node_id}
			    						).then((body) => {
			    							if(this.debug){
			                                    console.log("matter debug: refresh_node: response ", body);
			                                }
                                            if(typeof body.state == 'boolean'){
                                                if(body.state == true){
                                                    let item_el = refresh_button.closest(".extension-matter-adapter-item");
                                                    if(item_el){
                                                        item_el.classList.add('extension-matter-adapter-item-refreshed');
                                                    }
                                                }
                                                else{
                                                    this.flash_message('Failed to refresh (already refreshed?)')
                                                }
                                                
                                            }
			    						}).catch((err) => {
			    							if(this.debug){
			                                    console.error('matter adapter debug: caught error calling refresh_node: ', err);
			                                }
			    						});

                                        
			    					});
                                }
								
								
							}
						    
                        
						}
					    
                        
                        
                        
                        
                    
                        // Show firmware update status
                        if( typeof item_data['update'] != 'undefined' ){
                            if(item_data['update']['state'] == "updating"){
                                clone.classList.add('extension-matter-adapter-updating');
                                const clone_progress_bar = clone.querySelector('.extension-matter-adapter-update-progress-bar');
                                clone_progress_bar.style.width = item_data['update']['progress'] + "%";
                                const clone_progress_bar_percentage = clone.querySelector('.extension-matter-adapter-update-progress-bar-percentage');
                                clone_progress_bar_percentage.innerText = item_data['update']['progress'] + "%";
                                this.updating_firmware = true;
        					}
							else{
								clone.classList.remove('extension-matter-adapter-updating');
							}
                        }
						else{
							clone.classList.remove('extension-matter-adapter-updating');
						}
				
				
				
						// GENERATE LIST OF ATTRIBUTES
				
						
						if(typeof item_data['attributes'] != 'undefined'){
							const details_list_el = clone.querySelector('.extension-matter-adapter-item-details-list');
							if(details_list_el){
								for (const [endpoint_name, attributes_list] of Object.entries(item_data['attributes'])) {
									//console.log("endpoint_name: ", endpoint_name);
									let endpoint_el = details_list_el.querySelector('.extension-matter-adapter-item-details-list-' + endpoint_name);
									if(!endpoint_el){
										endpoint_el = document.createElement('ul');
										endpoint_el.classList.add('extension-matter-adapter-item-details-list-' + endpoint_name);
										details_list_el.appendChild(endpoint_el);
									}
									
									
									for (const [attribute_code, attribute] of Object.entries(attributes_list)) {
										const attribute_class_name = 'extension-matter-adapter-item-attribute-' + attribute_code.replaceAll('.Attributes.','-');
										//console.log("attribute_class_name: ", attribute_class_name);
										
										const cluster_name = attribute_code.split('.Attributes.')[0];
										const attribute_name = attribute_code.split('.Attributes.')[1];

                                        if(cluster_name == 'GeneralDiagnostics' && this.debug == false){
                                            continue
                                        }
                                        if(attribute_name == 'UpTime' || attribute_name == 'TotalOperationalHours' || attribute_name == 'RebootCount' || attribute_name == 'BootReason'){
                                            //if(this.debug){
                                            //    console.log("matter debug: skipping privacy sensitive attribute: ", attribute_name);
                                            //}
                                            continue
                                        }
										
										let attribute_header_el = null;
										let attribute_el = endpoint_el.querySelector("." + attribute_class_name);
										if(!attribute_el){
											attribute_el = document.createElement('li');
											attribute_el.classList.add(attribute_class_name);
											
											
											attribute_el.classList.add('extension-matter-adapter-item-details-cluster-name-' + cluster_name);
											endpoint_el.classList.add('extension-matter-adapter-item-details-cluster-name-' + cluster_name);
											
											attribute_header_el = document.createElement('div');
											attribute_header_el.classList.add('extension-matter-adapter-item-details-header');
											attribute_header_el.classList.add('extension-matter-adapter-flex-between');
											
											const attribute_title_el = document.createElement('span');
											attribute_title_el.classList.add('extension-matter-adapter-item-details-attribute-title');
											
											if(typeof attribute['value'] == 'undefined'){
												attribute['value'] = '?';
											}
											
											attribute_title_el.innerHTML = '<span class="extension-matter-adapter-item-details-attribute-title-cluster">' + attribute_code.replace('.Attributes.',' - </span><span>') + '</span><span class="extension-matter-adapter-item-details-attribute-value">' + attribute['value'] + '</span>';
											attribute_header_el.appendChild(attribute_title_el);
											
											attribute_el.appendChild(attribute_header_el);
											
											endpoint_el.appendChild(attribute_el);
										}
										
										
										if(typeof attribute['enabled'] == 'boolean'){
											let enabled_checkbox_el = attribute_el.querySelector('.extension-matter-adapter-item-details-attribute-enabled-checkbox');
											if(!enabled_checkbox_el && attribute_header_el){
												
												const unique_id = 'extension-matter-adapter-unique-' + thing_id + '-' + endpoint_name + '-' + attribute_code.replace('.Attributes.','-');
												//console.log("unique_id: ", unique_id);
												
												enabled_checkbox_el = document.createElement('input');
												enabled_checkbox_el.setAttribute('type','checkbox');
												enabled_checkbox_el.setAttribute('id',unique_id);
												enabled_checkbox_el.setAttribute('name',unique_id);
												
												enabled_checkbox_el.classList.add('extension-matter-adapter-item-details-attribute-enabled-checkbox');
												enabled_checkbox_el.addEventListener('change', () => {
								    				window.API.postJson(
								    					`/extensions/${this.id}/api/ajax`,
								    					{
															'action':'change_attribute',
															'thing_id':thing_id, 
															'endpoint_name':endpoint_name, 
															'attribute_code':attribute_code, 
															'attribute':'enabled', 
															'value':enabled_checkbox_el.checked
														}
                    
								    				).then((body) => {
								                        console.log("change_attribute response: ", body);
								                        if(body.state == true){
															if(this.debug){
										                        console.log("matter debug: regenerate_items: change_attribute response was OK");
															}
								                        }
								                        else{
															if(this.debug){
										                        console.error("matter debug: regenerate_items: change_attribute failed?");
															}
								                        }
                    
								    				}).catch((err) => {
														if(this.debug){
									                        console.error("matter debug: regenerate_items: caught error calling change_attribute: ", err);
														}
								    				});
												});
												
												attribute_header_el.appendChild(enabled_checkbox_el);
												
												const enabled_checkbox_label_el = document.createElement('label');
												enabled_checkbox_label_el.setAttribute('for', unique_id);
												attribute_header_el.appendChild(enabled_checkbox_label_el);
												
												
											}
											if(typeof attribute['customizations'] != 'undefined' && typeof attribute['customizations']['enabled'] == 'boolean'){
												enabled_checkbox_el.checked = attribute['customizations']['enabled'];
											}
											else if(typeof attribute['enabled'] == 'boolean'){
												enabled_checkbox_el.checked = attribute['enabled'];
											}
											else{
												enabled_checkbox_el.checked = false;
											}
											
										}
										
										if(!attribute_el){
											if(this.debug){
						                        console.error("matter debug: no attribute_el?");
											}
											continue
										}
										
										if(attribute_name == 'AcceptedCommandList'){
											//console.log("spotted AcceptedCommandList, does it have accepted_commands? ", typeof attribute['accepted_commands']);
											// Add list of accepted commands
											if(typeof attribute['accepted_commands'] != 'undefined' && attribute['accepted_commands'] != null){
												//console.warn("FOUND ACCEPTED COMMANDS: ", attribute['accepted_commands']);
												
												let accepted_commands_el = attribute_el.querySelector('.extension-matter-adapter-item-details-accepted-commands');
												if(!accepted_commands_el){
													//console.warn("creating new accepted commands list");
													const accepted_commands_list = Object.keys(attribute['accepted_commands']);
													
													accepted_commands_el = document.createElement('div');
													accepted_commands_el.classList.add('extension-matter-adapter-item-details-accepted-commands');
													accepted_commands_el.classList.add('extension-matter-adapter-area');
													accepted_commands_el.classList.add('extension-matter-adapter-show-if-developer');
												
													for(let ac = 0; ac < accepted_commands_list.length; ac++){
														const accepted_command_el = document.createElement('span');
														accepted_command_el.textContent = accepted_commands_list[ac];
														accepted_commands_el.appendChild(accepted_command_el);
													}
													attribute_el.appendChild(accepted_commands_el);
												}
												
											}
										}
										
										
										
										
										if(typeof attribute['property'] != 'undefined' && attribute['property'] != null && typeof attribute['property']['description'] == 'object' && attribute['property']['description'] != null){
											let property_container_el = attribute_el.querySelector('.extension-matter-adapter-item-details-property');
											if(!property_container_el){
												property_container_el = document.createElement('div');
												property_container_el.classList.add('extension-matter-adapter-item-details-property');
												property_container_el.classList.add('extension-matter-adapter-area');
												
												for (const [property_at, property_details] of Object.entries(attribute['property']['description'])) {
													let property_at_el = document.createElement('div');
													property_at_el.classList.add('extension-matter-adapter-flex-between');
													property_at_el.classList.add('extension-matter-adapter-flex-align-center');
													
													
													const label_el = document.createElement('span');
													label_el.textContent = property_at;
													property_at_el.appendChild(label_el);
													
													if(property_at == 'title' && typeof property_details == 'string'){
														const value_input_el = document.createElement('input');
														let current_value = property_details;
														value_input_el.setAttribute('type','text');
														value_input_el.setAttribute('value', property_details);
														value_input_el.addEventListener('blur', () => {
															let new_title = value_input_el.value.trim()
															new_title = new_title.replace(/[^a-zA-Z0-9\- ]/g, '');
															value_input_el.value = new_title;
															if(new_title.length > 0 && new_title.length < 30 && new_title != current_value){
																current_value = new_title;
											    				window.API.postJson(
											    					`/extensions/${this.id}/api/ajax`,
											    					{
																		'action':'change_attribute',
																		'thing_id':thing_id, 
																		'endpoint_name':endpoint_name, 
																		'attribute_code':attribute_code, 
																		'path':'description',
																		'attribute':'title', 
																		'value':value_input_el.value
																	}
                    
											    				).then((body) => {
																	if(this.debug){
												                        console.log("matter debug: change_attribute response: ", body);
																	}
											                        if(body.state == true){
											                            if(this.debug){
																			console.log("matter debug: change_attribute response was OK");
																		}
																		value_input_el.classList.add('extension-matter-adapter-green-bg');
																		setTimeout(() => {
																			value_input_el.classList.remove('extension-matter-adapter-green-bg');
																		},1000)
																		
											                        }
											                        else{
																		if(this.debug){
													                        console.error("matter debug: change_attribute failed?");
																		}
											                        }
                    
											    				}).catch((err) => {
																	if(this.debug){
												                        console.error("matter debug: caught error calling change_attribute: ", err);
																	}
											    				});
															}
										    				
														})
														property_at_el.appendChild(value_input_el);
													}
													else if(property_at == 'description'){
														continue
													}
													else{
														const value_el = document.createElement('span');
														value_el.classList.add('extension-matter-adapter-item-details-property-description-value');
														value_el.textContent = property_details;
														property_at_el.appendChild(value_el);
													}
													
													property_container_el.appendChild(property_at_el);
												}
												
												attribute_el.appendChild(property_container_el);
											}
											
										}
										
										if(typeof attribute['received_values'] != 'undefined'){
											let received_values_container_el = attribute_el.querySelector('.extension-matter-adapter-item-details-received-values');
											if(!received_values_container_el){
												received_values_container_el = document.createElement('div');
												received_values_container_el.classList.add('extension-matter-adapter-item-details-received-values');
												received_values_container_el.classList.add('extension-matter-adapter-area');
												attribute_el.appendChild(received_values_container_el);
											}
											const received_values_text = 'Received values: ' + attribute['received_values'].join(', ');
											if(received_values_container_el.textContent != received_values_text){
												received_values_container_el.textContent = received_values_text;
											}
										}
										
										
										
										
									}
									
									
								}
							}
							
						}
						
						if(brand_new_item){
							list.append(clone);
						}
    					
                    }
        			catch(err){
        				if(this.debug){
                            console.error("matter debug: caught general error while looping over nodez: ", err);
                        }
        			}
                    
                    
				} // end of for loop
				
				/*
                if(list.innerHTML == ""){
                    list.innerHTML = '<div id="extension-matter-adapter-no-devices-yet-hint"><h2>No Matter devices paired yet</h2><p>Click on the (+) button in the bottom right corner if you want to connect a new Matter device.</p></div>';
                }
                else{
                    // Show refresh button
        			//this.view.querySelector('#extension-matter-adapter-refresh-paired-list-button').classList.remove('extension-matter-adapter-hidden');
                }
				*/
                
                if(this.updating_firmware){
					// Disable all update buttons if an update is in progress
					var update_buttons = document.getElementsByClassName("extension-matter-adapter-item-update-button");
					for(var i = 0; i < update_buttons.length; i++)
					{
						update_buttons[i].disabled = true;
					}
                }
				else{
					var update_buttons = document.getElementsByClassName("extension-matter-adapter-item-update-button");
					for(var i = 0; i < update_buttons.length; i++)
					{
						update_buttons[i].disabled = false;
					}
				}
				/*
				try{
					const reading_list = document.getElementsByClassName('extension-matter-adapter-read-about-risks');
					for( var link in reading_list ){
						const element = reading_list[link]
						element.addEventListener('click', (event) => {
							//console.log(event);
							document.getElementById('extension-matter-adapter-content').classList = ['extension-matter-adapter-show-tab-tutorial'];
						});
					}
				}
				catch (e) {
					// statements to handle any exceptions
					//console.log("error creating reading list items: " , e); // pass exception object to error handler
				}
				*/
			
			}
			catch (err) {
				if(this.debug){
                    console.log("matter debug: caught general error while generating items: ", err);
                }
			}
			
		}
 
 
		start_pairing(){
            const wifi_ssid = this.view.querySelector('#extension-matter-adapter-wifi-ssid').value;
            const wifi_password = this.view.querySelector('#extension-matter-adapter-wifi-password').value;
            const wifi_remember = this.view.querySelector('#extension-matter-adapter-wifi-remember-checkbox').value;
            
            this.view.querySelector('#extension-matter-adapter-pairing-failed-hint').classList.add('extension-matter-adapter-hidden');
            //this.view.querySelector('#extension-matter-adapter-pairing-start-area').classList.add('extension-matter-adapter-hidden');

            if(this.wifi_credentials_available == false){
                if(wifi_ssid.length < 2){
                    if(this.debug){
                        console.log("matter debug: Wifi name is too short");
                    }
                    this.flash_message("That wifi name is too short");
                    return;
                }
                if(wifi_password.length < 8){
                    if(this.debug){
                        console.log("matter debug: Wifi password is too short");
                    }
                    this.flash_message("That wifi password is too short");
                    return;
                }
            }
            
            const code = this.pairing_code;
            if(this.debug){
                console.log("matter debug: Pairing code: ", code);
            }
            if(code.length < 5){
                if(this.debug){
					console.log("matter debug: pairing code was too short");
				}
                this.flash_message("That pairing code is too short");
                return;
            }
            /*
            if(!code.startsWith('MT:')){
                if(this.debug){
					console.log("matter debug: pairing code did not start with MT:");
				}
                this.flash_message("The pairing code should start with 'MT:'");
                return;
            }
            //this.device_to_pair = {"not":"needed"}
            
            if(this.device_to_pair == null){
                console.log("device_to_pair was null");
                return // shouldn't be possible, but just to be safe
            }
            */
			
			// Check if the Bluetooth addon is enabled, and if so, ask it to stop bluetooth scanning for a little while
			const bluetooth_view_el = document.getElementById('#extension-bluetoothpairing-view');
			if(bluetooth_view_el){
                if(this.debug){
                    console.log("matter debug: asking bluetooth addon to stop scanning for a little while...");
                }
                window.API.postJson(
					`/extensions/bluetoothpairing/api/ajax`,
					{'action':'shh'}
				).then((body) => { 
					if(this.debug){
                        console.log("matter debug: asked bluetooth addon to stop scanning for a little while. Its response body: ", body);
                    }
					if(typeof body.state == 'boolean'){
						if(body.state == false){
                            if(this.debug){
		                        console.error("matter debug: requested the Bluetooth addon to stop scanning for a little while, but it said no?");
							}
						}
						else if(body.state == true){
							if(this.debug){
		                        console.log("matter debug: succesfully requested the Bluetooth addon to stop scanning for a little while");
							}
						}
					}
                
				}).catch((err) => {
					if(this.debug){
                        console.error("matter debug: caught error asking the Bluetooth addon to stop scanning for a little while: ", err);
					}
                    //document.getElementById('extension-matter-adapter-start-normal-pairing-button').classList.remove('extension-matter-adapter-hidden');
				});
			}
			
			const wireless_type = this.view.querySelector('input[name="extension-matter-adapter-wireless-type"]:checked').value;
            if(this.debug){
                console.log("matter debug: wireless_type from radio buttons: ", wireless_type);
            }
            //document.getElementById('extension-matter-adapter-start-normal-pairing-button').classList.add('extension-matter-adapter-hidden');
            //document.getElementById('extension-matter-adapter-busy-pairing-indicator').classList.remove('extension-matter-adapter-hidden');
            
            this.initial_nodez_count = this.nodez.length; // if this increases, then a new device has been paired.
			
            //this.busy_pairing = true;
			if(!this.second_page_el){
				this.second_page_el = this.view.querySelector('#extension-matter-adapter-second-page');
			}
            
            this.view.classList.add('extension-matter-adapter-busy-pairing');

			if(this.second_page_el){
            	
				
                // Inform backend
                window.API.postJson(
					`/extensions/${this.id}/api/ajax`,
					{'action':'start_pairing',
                    'wifi_ssid':wifi_ssid,
                    'wifi_password':wifi_password,
                    'wifi_remember':wifi_remember,
					'wireless_type':wireless_type,
                    'pairing_type':'commission_with_code',
                    'code':code}
				).then((body) => { 
					if(this.debug){
                        console.log("matter debug: pair device via commission_with_code response: ", body);
                    }
					if(typeof body.state == 'boolean'){
						if(body.state == false){
							//this.view.querySelector('#extension-matter-adapter-pairing-failed-hint').classList.remove('extension-matter-adapter-hidden');
							this.view.classList.remove('extension-matter-adapter-busy-pairing');
							//this.busy_pairing = false;
							this.flash_message('Controller did not start pairing process');
						}
						else if(body.state == true){
							if(this.debug){
		                        console.log("matter debug: Matter server pairing process seems to have started succesfully");
							}
						}
					}
                
				}).catch((err) => {
                    //this.busy_pairing = false;
					if(this.debug){
                        console.error("matter debug: error making commission_with_code pairing request: ", err);
					}
					this.flash_message('Failed to start the pairing process: connection error?');
                    this.view.classList.remove('extension-matter-adapter-busy-pairing');
                    //document.getElementById('extension-matter-adapter-start-normal-pairing-button').classList.remove('extension-matter-adapter-hidden');
				});
				
			}
		}
		
		
		/*
		scan_qr_code(){
			
			if (('BarcodeDetector' in window) && ((await BarcodeDetector.getSupportedFormats()).includes('qr_code'))) {
				console.log('BarcodeDetector is supported');
			
				// Get video element 
				const video_el = document.getElementById('qr-video');

				if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
					const constraints = {
						video: true,
						audio: false
					};
  
					navigator.mediaDevices.getUserMedia(constraints).then(stream => video_el.srcObject = stream);
				}
			
				// Detect code function 
				const detectCode = () => {
				  barcodeDetector.detect(video).then(codes => {
				    for (const barcode of codes)  {
						console.log("Found QR code: ", barcode);
					
						setResult('Matter',{'data':barcode.rawValue});
			      
				    }
				  }).catch(err => {
				    console.error("CAught error using barcodeDetector: ", err);
				  })
				}

		        document.getElementById('start-button').addEventListener('click', () => {
				
					if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
						const constraints = {
							video: true,
							audio: false
						};
  
						navigator.mediaDevices.getUserMedia(constraints).then(stream => video_el.srcObject = stream);
					
			            window.detecting_interval = setInterval(detectCode, 100);
			            document.getElementById('scanner-container').style.display = 'block';
			            document.getElementById('intro').style.display = 'none';
					
					}
		        });
			
			
			
			}
			
		}
		
		*/
		
		
		
		start_local_qr_scanner(){
			if(this.debug){
                console.log("matter debug: in start_local_qr_scanner");
			}
			
			this.current_stream = null;
			
			const scanner_container_el = this.view.querySelector('#extension-matter-adapter-pairing-scanner-container');
			if(scanner_container_el){
				//scanner_container_el.innerHTML = '<div style="height:40rem;" class="extension-matter-adapter-flex-center extension-matter-adapter-area"><button>Scan QR code</button><span class="extension-matter-adapter-pairing-qr-choose-scanner-icon extension-matter-adapter-pairing-qr-choose-scanner-icon-camera"></span></div>';
				scanner_container_el.innerHTML = '';
			
				const create_qr_scanner = () => {
					if(this.debug){
                        console.log("matter debug: in create_qr_scanner");
					}
					scanner_container_el.innerHTML = '';
					
					const extra_video_wrapper_el = document.createElement('div');
					extra_video_wrapper_el.setAttribute('id','extension-matter-adapter-pairing-scanner-extra-wrapper');
					
					const video_el = document.createElement('video');
					video_el.setAttribute('id','extension-matter-adapter-qr-scanner-video');
					extra_video_wrapper_el.appendChild(video_el);
				
					const canvas_el = document.createElement('canvas');
					canvas_el.setAttribute('id','extension-matter-adapter-qr-scanner-canvas');
					extra_video_wrapper_el.appendChild(canvas_el);
				
					const context = canvas_el.getContext('2d', { willReadFrequently: true });
				
					const screenshot_el = document.createElement('img');
					//screenshot_el.setAttribute('id','extension-matter-adapter-qr-scanner-screenshot');
					screenshot_el.setAttribute('id','extension-matter-adapter-qr-scanner-guide-lines');
					extra_video_wrapper_el.appendChild(screenshot_el);
					
					scanner_container_el.appendChild(extra_video_wrapper_el);
					
					
					const stop_qr_scanning_button_el = document.createElement('button');
					stop_qr_scanning_button_el.setAttribute('id','extension-matter-adapter-qr-scanner-stop-button');
					stop_qr_scanning_button_el.classList.add('text-button');
					stop_qr_scanning_button_el.textContent = 'Stop scanning';
					stop_qr_scanning_button_el.addEventListener('click', () => {
						turn_off_qr_scanner();
					});
					scanner_container_el.appendChild(stop_qr_scanning_button_el);
					
					/*
					const guide_lines_el = document.createElement('div');
					guide_lines_el.setAttribute('id','extension-matter-adapter-qr-scanner-guide-lines');
					scanner_container_el.appendChild(guide_lines_el);
					*/
					const guide_lines_el = screenshot_el;
				
					const constraints = {
						video: {
							width: { min: 1080, ideal: 4096 },
							height: { min: 1080, ideal: 2160 },
							facingMode: 'environment'
						},
						audio: false
					};
					//navigator.mediaDevices.getUserMedia(constraints).then(stream => video.srcObject = stream);
					//navigator.mediaDevices.getUserMedia(constraints).then(stream => video.srcObject = stream);
	
	
	
	
					const detectCode = () => {
						//console.log("detectCode:  barcodeDetector: ", typeof barcodeDetector, barcodeDetector);
						//console.log("in detectCode");
						if(video_el.videoWidth){
							//console.log("video_el.videoWidth: ", video_el.videoWidth);
							//console.log("video_el.videoHeight: ", video_el.videoHeight);
							//console.log("video.width: ", video_el.offsetWidth);
							//console.log("video.height: ", video_el.offsetHeight);
							//guide_canvas.width = video_el.videoWidth;
							//guide_canvas.height = video_el.videHeight;
							//guide_context.clearRect(0, 0, canvas.width, canvas.height);



							let x_offset = 0;
							let y_offset = 0;
							if(video_el.videoWidth > 640){
							  x_offset = (video_el.videoWidth - 640) / 2;
							}
							if(video_el.videoHeight > 640){
							  y_offset = (video_el.videoHeight - 640) / 2;
							}
							//console.log("x_offset: ", x_offset);
							//console.log("y_offset: ", y_offset);

							canvas_el.width = 640; //video_el.videoWidth;
							canvas_el.height = 640; //video_el.videoHeight;

							let x_factor = video_el.offsetWidth / video_el.videoWidth;
							let y_factor = video_el.offsetHeight / video_el.videoHeight;
							//console.log("x_factor: ", x_factor);
							let guide_x_offset = x_offset * x_factor;
							let guide_y_offset = y_offset * y_factor;
							//console.log("guide_x_offset: ", guide_x_offset);
							guide_lines_el.style.left = Math.round(guide_x_offset) + 'px';
							guide_lines_el.style.width = Math.round(640 * x_factor) + 'px';

							guide_lines_el.style.top = Math.round(guide_y_offset) + 'px';
							guide_lines_el.style.height = Math.round(640 * y_factor) + 'px';



							// Draw the center of the current video frame to the canvas
							context.drawImage(video_el, x_offset, y_offset, canvas_el.width, canvas_el.height, 0, 0, canvas_el.width, canvas_el.height);

							const clamp = (num) => Math.min(Math.max(num, 0), 254)
							
							function contrastImage(imgData, contrast, brightness=0){  //input range [-100..100]
								var d = imgData.data;
								contrast = (contrast/100) + 1;  //convert to decimal & shift range: [0..2]
								var intercept = 128 * (1 - contrast) + brightness;
								for(var i=0;i<d.length;i+=4){   //r,g,b,a
									d[i] = clamp(d[i]*contrast + intercept);
									d[i+1] = clamp(d[i+1]*contrast + intercept);
									d[i+2] = clamp(d[i+2]*contrast + intercept);
								}
								return imgData;
							}

							if(contrast_factor){
								let image_data = context.getImageData(0, 0, canvas_el.width, canvas_el.height);
								image_data = contrastImage(image_data, contrast_factor * 15, contrast_factor * 15);
								context.putImageData(image_data,0,0);
							}
							contrast_factor++;
							if(contrast_factor > 4){
								contrast_factor = 0;
							}

							// Convert canvas to image data URL
							const dataURL = canvas_el.toDataURL('image/png');
							//console.log("imageData: ", typeof imageData, imageData);

							screenshot_el.src = dataURL;
						}
						else{
							if(this.debug){
								console.error("matter debug: video.videoWidth was zero");
							}
						}
					}
	
	
	
	
				    navigator.mediaDevices
				    .getUserMedia(constraints)
				    .then((stream) => {
						if(this.debug){
	                        console.log("matter debug: GOT VIDEO STREAM.  video_el: ", video_el, stream);
						}
						this.current_stream = stream;
						video_el.srcObject = stream;
						video_el.play();
					
						video_el.detecting_interval = setInterval(detectCode, 250);

                        setTimeout(() => {
                            const pairing_scanner_container_el = this.view.querySelector('#extension-matter-adapter-pairing-scanner-container');
                            if(pairing_scanner_container_el){
                                pairing_scanner_container_el.scrollIntoView({'behavior':'smooth','block':'center'});
                            }
                        },1000);
				    })
				    .catch((err) => {
						if(this.debug){
							console.error("matter debug: caught error getting video stream: ", err);
						}
						turn_off_qr_scanner();
						
				    });
				
				
				
				
				
				
					let contrast_factor = 0;

					const barcodeDetector = new BarcodeDetector({ formats: ['qr_code'] });
					//console.log("barcodeDetector: ", barcodeDetector);
					// Detect code function 

					screenshot_el.addEventListener('load', () => {
						//console.log("screenshot loaded");
						barcodeDetector.detect(screenshot_el)
						.then(codes => {
							//console.log("barcode codes: ", codes);
	  
							for (const barcode of codes)  {
								if(this.debug){
			                        console.log("matter debug: Found QR code: ", barcode);
								}
							
								if(typeof barcode.rawValue == 'string'){
									
									const raw_code = "" + barcode.rawValue;
									if(this.debug){
				                        console.log("matter debug: raw_code: ", raw_code);
									}
									let matter_code = '';
									//let codes = raw_code.match(/(MT:[A-Z0-9]{5}[^a-zA-Z\d\s][A-Z0-9]{13})/g);
									let codes = raw_code.match(/(MT:[A-Z0-9-.]{19})/g);
									
	
									if(codes && codes.length){
										matter_code = codes[0];
									}
									else{
										//codes = decodeURIComponent(raw_code).match(/(MT:[A-Z0-9]{5}-[A-Z0-9]{13})/g);
										codes = decodeURIComponent(raw_code).match(/(MT:[A-Z0-9-.]{19})/g);
										if(codes && codes.length){
											matter_code = codes[0];
										}
									}
									if(this.debug){
				                        console.log("matter debug: matter-code?: ", matter_code);
									}
						            if(typeof matter_code == 'string' && matter_code.startsWith("MT:")){
										
										if(this.debug){
					                        console.log("matter debug: FOUND A VALID MATTER CODE");
										}
										
										if(video_el && video_el.detecting_interval){
											clearInterval(video_el.detecting_interval);
										}
										
										//setResult('Matter',{'data':barcode.rawValue});
										scanner_container_el.innerHTML = '<p>Got it!</p><p>' + matter_code + '</p>';
										//turn_off_qr_scanner();
								
				                        this.pairing_code = barcode.rawValue;
            							
				                        this.view.querySelector('#extension-matter-adapter-pairing-code-input').value = this.pairing_code;
            							
				                        this.show_pairing_start_area();
										
										localStorage.setItem('extension-matter-adapter-last-pairing-code', this.pairing_code + '----|----' + Date.now() );
										
										
										
									}
									
									
								}
								
							}
						})
						.catch(err => {
							if(this.debug){
		                        console.error("matter debug: Caught error using barcodeDetector: ", err);
							}
							if(video_el.detecting_interval){
								clearInterval(video_el.detecting_interval);
							}
							//test_el.innerHTML = '<h1>' + err + '</h1>';
							//start_scan_fallback();
							turn_off_qr_scanner();
							this.generate_qr();
						})
					});
				}
			
			
				const turn_off_qr_scanner = () => {
					
		            if (this.current_stream) {
		              this.current_stream.getTracks().forEach(track => track.stop());
		              this.current_stream = null;
		            }

					//const current_video_stream_el = this.view.querySelector('#extension-matter-adapter-qr-scanner-video');
		            //if (current_video_stream_el) {
					//	current_video_stream_el.srcObject = null;
					//}
					
					scanner_container_el.innerHTML = '';
					
					const start_qr_scanner_button_el = document.createElement('div');
					start_qr_scanner_button_el.setAttribute('id','extension-matter-adapter-pairing-start-qr-scanner-button');
					
					const start_qr_scanner_title_el = document.createElement('h3');
					start_qr_scanner_title_el.textContent = 'Start QR code scanner';
					start_qr_scanner_button_el.appendChild(start_qr_scanner_title_el);
					
					const start_qr_scanner_icon_el = document.createElement('span');
					start_qr_scanner_icon_el.classList.add('extension-matter-adapter-pairing-qr-choose-scanner-icon');
					start_qr_scanner_icon_el.classList.add('extension-matter-adapter-pairing-qr-choose-scanner-icon-camera');
					start_qr_scanner_button_el.appendChild(start_qr_scanner_icon_el);
					
					start_qr_scanner_button_el.addEventListener('click', () => {
						create_qr_scanner();
					})
					scanner_container_el.appendChild(start_qr_scanner_button_el);
				}
			
				create_qr_scanner();
				//turn_off_qr_scanner();

				/*
				const constraints = {
					video: true,
					audio: false
				};

				navigator.mediaDevices.getUserMedia(constraints).
				then((stream) => {
					video.srcObject = stream;
	
	
				});
				*/
			

		        //document.getElementById('start-button').addEventListener('click', () => {

	
				
	
					/*
    
	

		
	
	
    
					*/
				
	
					/*
					navigator.mediaDevices.getUserMedia(constraints).then(stream => video.srcObject = stream);
	
					navigator.mediaDevices.getUserMedia(constraints)
					.then((stream) => {
						video_el.srcObject = stream;
		
			            window.detecting_interval = setInterval(detectCode, 1000);
        
	
					});
					*/
		            //document.getElementById('scanner-container').style.display = 'block';
		           	//document.getElementById('intro').style.display = 'none';

    

	
				//});
		
			}
			else{
				if(this.debug){
                    console.error("matter debug: missing qr scanner container");
				}
			}
		}
		
		
		
		
		
		
		
		
        // Generate QR code to go to QR code scanner (feels weird, but it works)
        generate_qr(){
            
            function make_id(length) {
               var result           = '';
               var characters       = 'ABCDEFGHIJKLMNPQRSTUVWXYZabcdefghijklmnpqrstuvwxyz123456789';
               var charactersLength = characters.length;
               for ( var i = 0; i < length; i++ ) {
                  result += characters.charAt(Math.floor(Math.random() * charactersLength));
               }
               return result;
            }
			
            
            // This ID is used only once, here, to exchange the matter pairing code via the Candle web server.
            this.uuid = make_id(8); //Math.round(Math.random() * 10000000);
            const short_url = 'candlesmarthome.com/qr?' + this.uuid;
            const long_url = 'https://www.' + short_url;
            
            this.view.querySelector('#extension-matter-adapter-short-qr-scan-url').innerText = short_url;
            this.view.querySelector('#extension-matter-adapter-mobile-short-qr-scan-url').innerText = short_url;
            
			this.matter_qr_scanner_url = long_url;
			this.view.querySelector('#extension-matter-adapter-qr-scan-link').href = long_url;
            //this.view.querySelector('#extension-matter-adapter-pairing-qr-choose-scanner-camera').href = long_url;
            this.view.querySelector('#extension-matter-adapter-mobile-qr-scan-link').href = long_url;
            
            const target_element = this.view.querySelector('#extension-matter-adapter-qr-code');
	        target_element.innerHTML = "";
    		
    	    var qrcode = new QRCode(target_element, {
    		    width : 300,
    		    height : 300
    	    });
    	    qrcode.makeCode(long_url);
        }
		
		
		
		// Non-blocking replacement for confirm(). Calls on_confirm only if the user clicks the confirm button.
		html_confirm(message, confirm_label, on_confirm){
			const old_el = document.getElementById('extension-matter-adapter-confirm-overlay');
			if(old_el){
				old_el.remove();
			}
			const overlay_el = document.createElement('div');
			overlay_el.setAttribute('id','extension-matter-adapter-confirm-overlay');
			const dialog_el = document.createElement('div');
			dialog_el.setAttribute('id','extension-matter-adapter-confirm-dialog');
			dialog_el.setAttribute('role','dialog');
			const message_el = document.createElement('p');
			message_el.textContent = message;
			dialog_el.appendChild(message_el);
			const buttons_el = document.createElement('div');
			buttons_el.setAttribute('id','extension-matter-adapter-confirm-buttons');
			const cancel_button_el = document.createElement('button');
			cancel_button_el.classList.add('text-button');
			cancel_button_el.textContent = 'Cancel';
			const confirm_button_el = document.createElement('button');
			confirm_button_el.classList.add('text-button');
			confirm_button_el.setAttribute('id','extension-matter-adapter-confirm-button');
			confirm_button_el.textContent = (typeof confirm_label == 'string' && confirm_label.length) ? confirm_label : 'OK';
			buttons_el.appendChild(cancel_button_el);
			buttons_el.appendChild(confirm_button_el);
			dialog_el.appendChild(buttons_el);
			overlay_el.appendChild(dialog_el);
			const close_dialog = () => {
				overlay_el.remove();
			}
			cancel_button_el.addEventListener('click', close_dialog);
			overlay_el.addEventListener('click', (event) => {
				if(event.target == overlay_el){
					close_dialog();
				}
			});
			confirm_button_el.addEventListener('click', () => {
				close_dialog();
				if(typeof on_confirm == 'function'){
					on_confirm();
				}
			});
			document.body.appendChild(overlay_el);
			cancel_button_el.focus();
		}
		
		
		flash_message(message){
			if(typeof message == 'string' && message.length){
				let flash_message_el = document.getElementById('extension-candleappstore-flash-message-container');
				if(flash_message_el == null){
					flash_message_el = document.createElement('div');
					flash_message_el.setAttribute('id','extension-candleappstore-flash-message-container');
					document.body.appendChild(flash_message_el);
				}
				if(flash_message_el){
					flash_message_el.innerHTML = '<h3>' + message + '</h3>';
					setTimeout(() => {
						flash_message_el.innerHTML = '';
					},3000);
				}
				else{
					alert(message);
				}
			}
		}
		
		
		
		
		get_vendor_from_mt_code(mt_code){
			
			if(typeof mt_code != 'string'){
				console.error("get_vendor_from_mt_code: provided mt_code was not a string: ", mt_code);
				return ''
			}
			
            if (!mt_code.startsWith('MT:')) {
             	console.error("mt_code did not start with MT:");
				return ''
            }

            
            if (mt_code.length < 20) {
				console.error("mt_code was too short");
				return ''
            }
			
			const encoded_part = mt_code.substring(3);
			
			function decode_base_38(encoded_part){
				const char_array = encoded_part.split("").map(char => char.charCodeAt(0) - 48);
				//console.log("get_vendor_from_mt_code: char_array: ", char_array);
				let total_decimal = 0;
				for (let ca = 0; ca < char_array.length; ca++) {
					total_decimal += char_array[ca] * Math.pow(38, (char_array.length - ca) - 1);
				}
				//console.log("get_vendor_from_mt_code: total_decimal: ", total_decimal);
				return total_decimal.toString();
			}
			
			
			
	        const BASE38_CHARS = [
	          '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I',
	          'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '-', '.'
	        ];

	        function base38Decode(str) {
	          const result = [];

	          for (let i = 0; i < str.length; ) {
	            let chunkSize, byteCount;

	            if (i + 5 <= str.length) {
	              chunkSize = 5;
	              byteCount = 3;
	            } else if (i + 4 <= str.length) {
	              chunkSize = 4;
	              byteCount = 2;
	            } else if (i + 2 <= str.length) {
	              chunkSize = 2;
	              byteCount = 1;
	            } else {
	              throw new Error('Invalid base38 string length');
	            }

	            let value = 0;
	            for (let j = 0; j < chunkSize; j++) {
	              const char = str[i + j];
	              const index = BASE38_CHARS.indexOf(char);
	              if (index === -1) {
	                throw new Error(`Invalid character: ${char}`);
	              }
	              value += index * Math.pow(38, j);
	            }

	            for (let j = 0; j < byteCount; j++) {
	              result.push(value & 0xFF);
	              value >>= 8;
	            }

	            i += chunkSize;
	          }

	          return new Uint8Array(result);
	        }
			
			const decoded_mt_code = base38Decode(encoded_part)
			
			
			//console.log("get_vendor_from_mt_code: decoded_mt_code: ", decoded_mt_code);

	        function get_bits(encoded_part, starting_position=3, desired_length=16) {
				let output = 0;

				for (let i = 0; i < desired_length; i++) {
		            const bit_index = starting_position + i;
		            const byte_index = Math.floor(bit_index / 8);
		            const bit_offset = bit_index % 8;

		            if (byte_index >= encoded_part.length){
						break
					}

		            const bit = (encoded_part[byte_index] >> bit_offset) & 1;
		            output |= (bit << i);
				}

				return output;
	        }
			
            const raw_vendor_id = get_bits(decoded_mt_code);
			//console.log("get_vendor_from_mt_code: raw vendor_id: ", raw_vendor_id);
            return this.vendor_id_lookup(raw_vendor_id);
			
		}
		
		
		
		get_old_pairing_codes_list(){
			if(this.debug){
				console.log("matter debug: in get_old_pairing_codes_list");
			}
			
			window.API.postJson(
				`/extensions/${this.id}/api/ajax`,
				{'action':'get_old_pairing_codes'}
            
			).then((body) => {
                if(this.debug){
					console.log("matter debug: get_old_pairing_codes response: ", body);
				}
                if(typeof body.state == 'boolean' && body.state == true){
                    if(this.debug){
                        console.log("matter debug: get_old_pairing_codes response was OK");
                    }
					if(typeof body.old_pairing_codes != 'undefined'){
						this.old_pairing_codes = body.old_pairing_codes;
						this.render_old_pairing_codes_list();
					}
                }
                else{
                    if(this.debug){
                        console.warn("matter debug: get_old_pairing_codes response body indicates failure: ", body);
                    }
                }
            
			}).catch((err) => {
				if(this.debug){
					console.error("matter debug: caught error calling get_old_pairing_codes: ", err);
				}
			});
		}


		
		render_old_pairing_codes_list(){
			if(this.debug){
				console.log("matter debug: in render_old_pairing_codes_list");
			}
			if(this.old_pairing_codes){
				const old_codes_list_el = this.view.querySelector('#extension-matter-adapter-pairing-old-pairing-codes-list');
				if(old_codes_list_el){
                    old_codes_list_el.innerHTML = '';
					for (const [pairing_code, device_details] of Object.entries(this.old_pairing_codes)) {
						if(this.debug){
							console.log("matter debug: render_old_pairing_codes_list:  pairing_code,device_details: ", pairing_code, device_details);
						}
						const old_code_item_el = document.createElement('div');
						old_code_item_el.classList.add('extension-matter-adapter-old-pairing-code-item');
						old_code_item_el.classList.add('extension-matter-adapter-flex-align-center');
						old_code_item_el.classList.add('extension-matter-adapter-flex-between');
                        old_code_item_el.classList.add('extension-matter-adapter-printable');
						
						const names_wrapper_el = document.createElement('div');
						names_wrapper_el.classList.add('extension-matter-adapter-flex-wrap-when-narrow');
                        names_wrapper_el.classList.add('extension-matter-adapter-printable');
						
						const vendor_name_el = document.createElement('span');
						vendor_name_el.classList.add('extension-matter-adapter-old-pairing-code-item-vendor-name');
						vendor_name_el.textContent = device_details['vendor_name'];
						names_wrapper_el.appendChild(vendor_name_el);
                        names_wrapper_el.classList.add('extension-matter-adapter-printable');
						
						const product_name_el = document.createElement('span');
						product_name_el.classList.add('extension-matter-adapter-old-pairing-code-item-product-name');
						product_name_el.textContent = device_details['product_name'];
						names_wrapper_el.appendChild(product_name_el);
                        names_wrapper_el.classList.add('extension-matter-adapter-printable');
						
						old_code_item_el.appendChild(names_wrapper_el);
                        old_code_item_el.classList.add('extension-matter-adapter-printable');
						
						const qr_code_el = document.createElement('div');
                        qr_code_el.classList.add('extension-matter-adapter-printable');
						qr_code_el.classList.add('extension-matter-adapter-old-pairing-code-item-qr-code');
			    	    let qrcode = new QRCode( qr_code_el, {
			    		    width : 70,
			    		    height : 70
			    	    });
			    	    qrcode.makeCode(pairing_code);
						old_code_item_el.appendChild(qr_code_el);
						
						old_code_item_el.addEventListener('click', () => {
							this.view.querySelector('#extension-matter-adapter-pairing-code-input').value = pairing_code;
							this.pairing_code = pairing_code;
							if(this.debug){
								console.log("matter debug: this.pairing_code from old codes list is now: ", this.pairing_code);
							}
							if(this.pairing_code.startsWith('MT:')){
								this.view.querySelector('#extension-matter-adapter-pairing-qr-choose-scanner-area').classList.add('extension-matter-adapter-hidden');
								this.show_pairing_start_area();
							}
							else{
								this.flash_message('Sorry, that old pairing code seems to be invalid');
							}
						});
						
						old_codes_list_el.appendChild(old_code_item_el);
					}
					
					if(old_codes_list_el.childNodes.length){

                        const button_container_el = document.createElement('div');
                        button_container_el.classList.add('extension-matter-adapter-flex-between');

                        // SHOW IMPORT/EXPORT PAIRING CODES

                        const export_old_codes_button_el = document.createElement('button');
						export_old_codes_button_el.setAttribute('id','extension-matter-adapter-export-old-codes-button');
						export_old_codes_button_el.textContent = '📖 Import/Export';
						export_old_codes_button_el.classList.add('text-button');
						export_old_codes_button_el.addEventListener('click', () => {
                            const pairing_codes_export_container_el = this.view.querySelector('#extension-matter-adapter-export-old-pairing-codes-container');
                            if(pairing_codes_export_container_el){
                                if(pairing_codes_export_container_el.classList.contains('extension-matter-adapter-hidden')){
                                    this.view.querySelector('#extension-matter-adapter-export-old-pairing-codes-textarea').textContent = JSON.stringify(this.old_pairing_codes,null,4);
                                    pairing_codes_export_container_el.classList.remove('extension-matter-adapter-hidden');
                                }
                                else{
                                    pairing_codes_export_container_el.classList.add('extension-matter-adapter-hidden')
                                }
                            }
                        });

                        button_container_el.appendChild(export_old_codes_button_el);



                        // PRINT PAIRING CODES
						const print_old_codes_button_el = document.createElement('button');
						print_old_codes_button_el.setAttribute('id','extension-matter-adapter-print-old-codes-button');
						print_old_codes_button_el.textContent = 'Print';
						print_old_codes_button_el.classList.add('text-button');
						print_old_codes_button_el.addEventListener('click', () => {
							if(!old_codes_list_el){
								return // what are the odds of this happening? Zero?
							}
							old_codes_list_el.classList.add('printable');
							
							const cleanup = () => {
								window.removeEventListener('focus', cleanup);
								const remove_me = document.getElementById('extension-matter-adapter-print-css');
								if(remove_me){
									if(this.debug){
										console.log("matter debug: found and removed the style element with print CSS");
									}
									remove_me.remove();
								}
								else if(this.debug){
									console.warn("matter debug: could not find the print CSS style element. Already removed?");
								}
								old_codes_list_el.classList.remove('printable');
							}
							
							
							// temporarily add a stylesheet that limits printing to only the list
							const print_css = `
								@media print {
                                  #extension-matter-adapter-pairing-steps div:not(.extension-matter-adapter-printable),
                                  #extension-matter-adapter-print-old-codes-button,
                                  #main-menu,
                                  #extension-matter-adapter-back-button,
                                  h2{
                                    display: none!important;
                                  }
                                  .extension-matter-adapter-printable{
                                    color:black!important;
                                  }
                                  .extension-matter-adapter-old-pairing-code-item{padding:1rem}
                                  
								}
							`;
							
							let print_style_el = document.getElementById('extension-matter-adapter-print-css');
							if(print_style_el == null){
								print_style_el = document.createElement('style');
								print_style_el.setAttribute('id','extension-matter-adapter-print-css');
								print_style_el.textContent = print_css;
								document.head.appendChild(print_style_el);
								if(this.debug){
									console.log('matter adapter debug: print CSS added to head');
								}
								
								window.onafterprint = () => {
								   if(this.debug){
                                    console.log("matter debug: window.onafterprint: Printing completed...?");
                                   }
								}
								window.addEventListener('focus', () => {
									if(this.debug){
                                        console.log("matter debug: window gained focus.. after printing?");
                                    }
									cleanup();
								});
							}
							else{
								if(this.debug){
									console.warn("matter debug: unexpectedly the print css style element already exists");
								}
							}
							
							setTimeout(() => {
								window.print();
							},10);
							
							
						});
						
                        button_container_el.appendChild(print_old_codes_button_el);
						old_codes_list_el.appendChild(button_container_el);
					}
					
				}
				
			}
			
		}
		
		
		
		
		vendor_id_lookup(vendor_id){
			const matter_vendors_lookup = {
    "1": {
        "legal": "Panasonic Holdings Corporation",
        "url": "https://holdings.panasonic/global/",
        "vendor": "Panasonic"
    },
    "2": {
        "vendor": "Sony"
    },
    "3": {
        "vendor": "Samsung"
    },
    "4": {
        "vendor": "Philips"
    },
    "5": {
        "vendor": "Freescale"
    },
    "6": {
        "vendor": "Oki Semiconductors"
    },
    "7": {
        "vendor": "Texas Instruments"
    },
    "4096": {
        "vendor": "Cirronet"
    },
    "4097": {
        "vendor": "Chipcon"
    },
    "4098": {
        "vendor": "Ember"
    },
    "4099": {
        "vendor": "NTS"
    },
    "4100": {
        "vendor": "Freescale"
    },
    "4101": {
        "vendor": "IP Com"
    },
    "4102": {
        "vendor": "San Juan Software"
    },
    "4103": {
        "vendor": "TUV"
    },
    "4104": {
        "vendor": "Integration"
    },
    "4105": {
        "vendor": "BM SpA"
    },
    "4106": {
        "vendor": "AwarePoint"
    },
    "4107": {
        "legal": "Signify Netherlands B.V.",
        "url": "https://www.signify.com/",
        "vendor": "Signify"
    },
    "4108": {
        "vendor": "Luxoft"
    },
    "4109": {
        "vendor": "Korwin"
    },
    "4110": {
        "vendor": "One RF Technology"
    },
    "4111": {
        "vendor": "Software Technologies Group"
    },
    "4112": {
        "vendor": "Telegesis"
    },
    "4113": {
        "vendor": "Visonic"
    },
    "4114": {
        "vendor": "Insta"
    },
    "4115": {
        "vendor": "Atalum"
    },
    "4116": {
        "vendor": "Atmel"
    },
    "4117": {
        "vendor": "Develco"
    },
    "4118": {
        "vendor": "Honeywell"
    },
    "4119": {
        "vendor": "RadioPulse"
    },
    "4120": {
        "vendor": "Renesas"
    },
    "4121": {
        "vendor": "Xanadu Wireless"
    },
    "4122": {
        "vendor": "NEC Engineering"
    },
    "4123": {
        "vendor": "Yamatake Corporation"
    },
    "4124": {
        "vendor": "Tendril Networks"
    },
    "4125": {
        "legal": "Fortune Brands Innovation Inc",
        "url": "https://www.fbin.com/",
        "vendor": "Fortune Brands"
    },
    "4126": {
        "vendor": "MaxStream"
    },
    "4127": {
        "vendor": "Neurocom"
    },
    "4128": {
        "vendor": "Institute for Information Industry"
    },
    "4129": {
        "legal": "Legrand",
        "url": "https://www.legrand.com",
        "vendor": "Legrand Group"
    },
    "4130": {
        "vendor": "iControl"
    },
    "4131": {
        "vendor": "Raymarine"
    },
    "4132": {
        "vendor": "LS Research"
    },
    "4133": {
        "vendor": "Onity Inc."
    },
    "4134": {
        "vendor": "Mono Products"
    },
    "4135": {
        "vendor": "RF Technologies"
    },
    "4136": {
        "vendor": "Itron"
    },
    "4137": {
        "vendor": "Tritech"
    },
    "4138": {
        "vendor": "Embedit A/S"
    },
    "4139": {
        "vendor": "S3C"
    },
    "4140": {
        "vendor": "Siemens"
    },
    "4141": {
        "vendor": "Mindtech"
    },
    "4142": {
        "legal": "LG Electronics, Inc.",
        "vendor": "LG Electronics"
    },
    "4143": {
        "vendor": "Mitsubishi Electric Corp."
    },
    "4144": {
        "vendor": "Johnson Controls"
    },
    "4145": {
        "vendor": "Secure Meters (UK) Ltd"
    },
    "4146": {
        "vendor": "Knick"
    },
    "4147": {
        "vendor": "Viconics"
    },
    "4148": {
        "vendor": "Flexipanel"
    },
    "4149": {
        "vendor": "Piasim Corporation Pte., Ltd."
    },
    "4150": {
        "vendor": "Trane"
    },
    "4151": {
        "legal": "NXP Semiconductors N.V.",
        "url": "https://www.nxp.com",
        "vendor": "NXP Semiconductors"
    },
    "4152": {
        "vendor": "Living Independently Group"
    },
    "4153": {
        "vendor": "AlertMe.com"
    },
    "4154": {
        "vendor": "Daintree"
    },
    "4155": {
        "vendor": "Aiji System"
    },
    "4156": {
        "vendor": "Telecom Italia"
    },
    "4157": {
        "vendor": "Mikrokrets AS"
    },
    "4158": {
        "vendor": "Oki Semiconductor"
    },
    "4159": {
        "vendor": "Newport Electonics"
    },
    "4160": {
        "vendor": "Control 4"
    },
    "4161": {
        "legal": "STMicroelectronics"
    },
    "4162": {
        "vendor": "Ad-Sol Nissin Corp"
    },
    "4163": {
        "vendor": "DCSI"
    },
    "4164": {
        "vendor": "France Telecom"
    },
    "4165": {
        "vendor": "muNet"
    },
    "4166": {
        "vendor": "Autani Corporation"
    },
    "4167": {
        "vendor": "Colorado vNet"
    },
    "4168": {
        "vendor": "Aerocomm, Inc."
    },
    "4169": {
        "legal": "Silicon Laboratories Inc NASDAQ: SLAB",
        "url": "https://www.silabs.com/",
        "vendor": "Silicon Labs"
    },
    "4170": {
        "vendor": "Inncom International Inc."
    },
    "4171": {
        "vendor": "Cooper Power Systems"
    },
    "4172": {
        "vendor": "Synapse"
    },
    "4173": {
        "vendor": "Fisher Pierce/Sunrise"
    },
    "4174": {
        "vendor": "CentraLite Systems, Inc."
    },
    "4175": {
        "vendor": "Crane Wireless Monitoring Solutions"
    },
    "4176": {
        "vendor": "Mobilarm Limited"
    },
    "4177": {
        "vendor": "iMonitor Research Ltd."
    },
    "4178": {
        "vendor": "Bartech"
    },
    "4179": {
        "vendor": "MeshNetics"
    },
    "4180": {
        "vendor": "LS Industrial Systems Co. Ltd."
    },
    "4181": {
        "vendor": "Cason Engineering plc"
    },
    "4182": {
        "vendor": "Wireless Glue Networks Inc."
    },
    "4183": {
        "vendor": "Elster"
    },
    "4184": {
        "vendor": "SMS Tecnologia Eletro;nica"
    },
    "4185": {
        "vendor": "Onset Computer Corporation"
    },
    "4186": {
        "vendor": "Riga Development"
    },
    "4187": {
        "vendor": "Energate"
    },
    "4188": {
        "vendor": "ConMed Linvatec"
    },
    "4189": {
        "vendor": "PowerMand"
    },
    "4190": {
        "legal": "Schneider Electric"
    },
    "4191": {
        "vendor": "Eaton Corporation"
    },
    "4192": {
        "vendor": "Telular Corporation"
    },
    "4193": {
        "vendor": "Delphi Medical Systems"
    },
    "4194": {
        "vendor": "EpiSensor Limited"
    },
    "4195": {
        "vendor": "Landis+Gyr"
    },
    "4196": {
        "vendor": "Kaba Group"
    },
    "4197": {
        "vendor": "Shure Incorporated"
    },
    "4198": {
        "vendor": "Comverge, Inc."
    },
    "4199": {
        "vendor": "DBS Lodging Technologies, LLC."
    },
    "4200": {
        "vendor": "Energy Aware Technology Inc."
    },
    "4201": {
        "vendor": "Hidalgo Limited"
    },
    "4202": {
        "vendor": "Air2App"
    },
    "4203": {
        "vendor": "AMX"
    },
    "4204": {
        "vendor": "EDMI Pty Ltd"
    },
    "4205": {
        "vendor": "Cyan Ltd"
    },
    "4206": {
        "vendor": "System SPA"
    },
    "4207": {
        "vendor": "Telit"
    },
    "4208": {
        "vendor": "Kaga Electronics"
    },
    "4209": {
        "vendor": "Astrel Group SRL"
    },
    "4210": {
        "vendor": "Certicom"
    },
    "4211": {
        "vendor": "Gridpoint"
    },
    "4212": {
        "vendor": "Profile Systems LLC"
    },
    "4213": {
        "vendor": "Compacta International Ltd"
    },
    "4214": {
        "vendor": "Freestyle Technology Pty Ltd."
    },
    "4215": {
        "vendor": "Alektrona"
    },
    "4216": {
        "legal": "Computime Limited",
        "vendor": "ntve home"
    },
    "4217": {
        "vendor": "Remote Technologies, Inc."
    },
    "4218": {
        "vendor": "Wavecom S.A."
    },
    "4219": {
        "vendor": "Energy Optimizers Ltd."
    },
    "4220": {
        "vendor": "GE"
    },
    "4221": {
        "vendor": "Jetlun"
    },
    "4222": {
        "vendor": "Cipher Systems"
    },
    "4223": {
        "vendor": "Corporate Systems Engineering"
    },
    "4224": {
        "vendor": "ecobee"
    },
    "4225": {
        "vendor": "SMK"
    },
    "4226": {
        "vendor": "Meshworks Wireless Oy"
    },
    "4227": {
        "vendor": "Ellips B.V."
    },
    "4228": {
        "vendor": "Secure electrans"
    },
    "4229": {
        "vendor": "CEDO"
    },
    "4230": {
        "vendor": "Toshiba"
    },
    "4231": {
        "vendor": "Digi International"
    },
    "4232": {
        "vendor": "Ubilogix"
    },
    "4233": {
        "vendor": "Echelon"
    },
    "4240": {
        "legal": "Green Energy Options Ltd",
        "url": "https://www.geotogether.com/",
        "vendor": "Green Energy Options"
    },
    "4241": {
        "vendor": "Silver Spring Networks"
    },
    "4242": {
        "vendor": "Black  and  Decker"
    },
    "4243": {
        "vendor": "Aztech Associates Inc."
    },
    "4244": {
        "vendor": "A and D Co., Ltd."
    },
    "4245": {
        "vendor": "Rainforest Automation"
    },
    "4246": {
        "vendor": "Carrier Electronics"
    },
    "4247": {
        "vendor": "SyChip/Murata"
    },
    "4248": {
        "vendor": "OpenPeak"
    },
    "4249": {
        "vendor": "PassiveSystems"
    },
    "4250": {
        "vendor": "MMB Research"
    },
    "4251": {
        "legal": "Leviton Manufacturing Company",
        "url": "https://www.leviton.com",
        "vendor": "Leviton"
    },
    "4252": {
        "vendor": "Korea Electric Power Data Network Co., Ltd."
    },
    "4253": {
        "vendor": "Comcast"
    },
    "4254": {
        "vendor": "NEC Electronics"
    },
    "4255": {
        "vendor": "Netvox"
    },
    "4256": {
        "vendor": "U-Control"
    },
    "4257": {
        "vendor": "Embedia Technologies Corp"
    },
    "4258": {
        "vendor": "Sensus"
    },
    "4259": {
        "vendor": "Sunrise Technologies"
    },
    "4260": {
        "vendor": "Memtech Corp"
    },
    "4261": {
        "vendor": "Freebox"
    },
    "4262": {
        "vendor": "M2 Labs Ltd."
    },
    "4263": {
        "vendor": "British Gas"
    },
    "4264": {
        "vendor": "Sentec Ltd."
    },
    "4265": {
        "vendor": "Navetas"
    },
    "4266": {
        "vendor": "Lightspeed Technologies"
    },
    "4267": {
        "vendor": "Oki Electric Industry Co., Ltd."
    },
    "4268": {
        "vendor": "S I - Sistemas Inteligentes Eletro;nicos Ltda"
    },
    "4269": {
        "vendor": "Dometic"
    },
    "4270": {
        "vendor": "Alps"
    },
    "4271": {
        "vendor": "EnergyHub"
    },
    "4272": {
        "vendor": "Kamstrup"
    },
    "4273": {
        "vendor": "EchoStar"
    },
    "4274": {
        "vendor": "EnerNOC"
    },
    "4275": {
        "vendor": "Eltav"
    },
    "4276": {
        "vendor": "Belkin"
    },
    "4277": {
        "vendor": "XStreamHD - Wireless Ventures"
    },
    "4278": {
        "vendor": "Saturn South Pty Ltd"
    },
    "4279": {
        "vendor": "GreenTrapOnline A/S"
    },
    "4280": {
        "vendor": "SmartSynch, Inc."
    },
    "4281": {
        "vendor": "Nyce Control, Inc."
    },
    "4282": {
        "vendor": "ICM Controls Corp"
    },
    "4283": {
        "vendor": "Millennium Electronics, PTY Ltd."
    },
    "4284": {
        "vendor": "Motorola, Inc"
    },
    "4285": {
        "vendor": "Emerson White-Rodgers"
    },
    "4286": {
        "vendor": "Radio Thermostat Company of America"
    },
    "4287": {
        "vendor": "OMRON Corporation"
    },
    "4288": {
        "vendor": "GiiNii Global Limited"
    },
    "4289": {
        "vendor": "Fujitsu General Limited"
    },
    "4290": {
        "vendor": "Peel Technologies, Inc."
    },
    "4291": {
        "vendor": "Accent S.p.A."
    },
    "4292": {
        "vendor": "ByteSnap Design Ltd."
    },
    "4293": {
        "vendor": "NEC TOKIN Corporation"
    },
    "4294": {
        "vendor": "G4S Justice Services"
    },
    "4295": {
        "vendor": "Trilliant Networks, Inc."
    },
    "4296": {
        "vendor": "Electrolux Italia S.p.A"
    },
    "4297": {
        "vendor": "Onzo Ltd"
    },
    "4298": {
        "vendor": "EnTek Systems"
    },
    "4299": {
        "vendor": "Philips"
    },
    "4300": {
        "vendor": "Mainstream Engineering"
    },
    "4301": {
        "vendor": "Indesit Company"
    },
    "4302": {
        "vendor": "THINKECO, INC."
    },
    "4303": {
        "vendor": "2D2C, Inc."
    },
    "4304": {
        "legal": "Qorvo, Inc.",
        "url": "https://www.qorvo.com/",
        "vendor": "Qorvo"
    },
    "4305": {
        "vendor": "InterCEL"
    },
    "4306": {
        "vendor": "LG Electronics"
    },
    "4307": {
        "vendor": "Mitsumi Electric Co.,Ltd."
    },
    "4308": {
        "vendor": "Mitsumi Electric Co.,Ltd."
    },
    "4309": {
        "vendor": "Zentrum Mikroelektronik Dresden AG (ZMDI)"
    },
    "4310": {
        "vendor": "Nest Labs, Inc."
    },
    "4311": {
        "vendor": "Exegin Technologies, Ltd."
    },
    "4312": {
        "vendor": "Honeywell"
    },
    "4313": {
        "vendor": "Takahata Precision Co. Ltd."
    },
    "4314": {
        "vendor": "SUMITOMO ELECTRIC NETWORKS, INC."
    },
    "4315": {
        "vendor": "GE Energy"
    },
    "4316": {
        "vendor": "GE Appliances"
    },
    "4317": {
        "vendor": "Radiocrafts AS"
    },
    "4318": {
        "vendor": "Ceiva"
    },
    "4319": {
        "vendor": "TEC and CO Co., Ltd"
    },
    "4320": {
        "vendor": "Chameleon Technology (UK) Ltd"
    },
    "4321": {
        "vendor": "Samsung"
    },
    "4322": {
        "vendor": "ruwido austria gmbh"
    },
    "4323": {
        "vendor": "Huawei Technologies Co., Ltd."
    },
    "4324": {
        "vendor": "Huawei Technologies Co., Ltd."
    },
    "4325": {
        "vendor": "Greenwave Reality"
    },
    "4326": {
        "vendor": "BGlobal Metering Ltd"
    },
    "4327": {
        "vendor": "Mindteck"
    },
    "4328": {
        "vendor": "Ingersoll-Rand"
    },
    "4329": {
        "vendor": "Dius Computing Pty Ltd"
    },
    "4330": {
        "vendor": "Embedded Automation, Inc."
    },
    "4331": {
        "vendor": "ABB"
    },
    "4332": {
        "vendor": "Sony"
    },
    "4333": {
        "vendor": "Genus Power Infrastructures Limited"
    },
    "4334": {
        "legal": "Universal Electronics Inc",
        "url": "https://www.uei.com/",
        "vendor": "UEI"
    },
    "4335": {
        "vendor": "Universal Electronics, Inc."
    },
    "4336": {
        "vendor": "Metrum Technologies, LLC"
    },
    "4337": {
        "vendor": "Cisco"
    },
    "4338": {
        "legal": "ubisys technologies GmbH",
        "url": "https://www.ubisys.de",
        "vendor": "ubisys"
    },
    "4339": {
        "vendor": "Consert"
    },
    "4340": {
        "vendor": "Crestron Electronics"
    },
    "4341": {
        "vendor": "Enphase Energy"
    },
    "4342": {
        "vendor": "Invensys Controls"
    },
    "4343": {
        "vendor": "Mueller Systems, LLC"
    },
    "4344": {
        "vendor": "AAC Technologies Holding"
    },
    "4345": {
        "vendor": "U-NEXT Co., Ltd"
    },
    "4346": {
        "vendor": "Steelcase Inc."
    },
    "4347": {
        "vendor": "Telematics Wireless"
    },
    "4348": {
        "vendor": "Samil Power Co., Ltd"
    },
    "4349": {
        "vendor": "Pace Plc"
    },
    "4350": {
        "vendor": "Osborne Coinage Co."
    },
    "4351": {
        "vendor": "Powerwatch"
    },
    "4352": {
        "vendor": "CANDELED GmbH"
    },
    "4353": {
        "vendor": "FlexGrid S.R.L"
    },
    "4354": {
        "vendor": "Humax"
    },
    "4355": {
        "vendor": "Universal Devices"
    },
    "4356": {
        "vendor": "Advanced Energy"
    },
    "4357": {
        "vendor": "BEGA Gantenbrink-Leuchten"
    },
    "4358": {
        "vendor": "Brunel University"
    },
    "4359": {
        "vendor": "Panasonic R and D Center Singapore"
    },
    "4360": {
        "vendor": "eSystems Research"
    },
    "4361": {
        "vendor": "Panamax"
    },
    "4362": {
        "legal": "Samsung SmartThings"
    },
    "4363": {
        "vendor": "EM-Lite Ltd."
    },
    "4364": {
        "vendor": "Osram Sylvania"
    },
    "4365": {
        "vendor": "2 Save Energy Ltd."
    },
    "4366": {
        "vendor": "Planet Innovation Products Pty Ltd"
    },
    "4367": {
        "vendor": "Ambient Devices, Inc."
    },
    "4368": {
        "vendor": "Profalux"
    },
    "4369": {
        "vendor": "Billion Electric Company (BEC)"
    },
    "4370": {
        "vendor": "Embertec Pty Ltd"
    },
    "4371": {
        "vendor": "IT Watchdogs"
    },
    "4372": {
        "vendor": "Reloc"
    },
    "4373": {
        "vendor": "Intel Corporation"
    },
    "4374": {
        "vendor": "Trend Electronics Limited"
    },
    "4375": {
        "vendor": "Moxa"
    },
    "4376": {
        "vendor": "QEES"
    },
    "4377": {
        "vendor": "SAYME Wireless Sensor Networks"
    },
    "4378": {
        "vendor": "Pentair Aquatic Systems"
    },
    "4379": {
        "vendor": "Orbit Irrigation"
    },
    "4380": {
        "vendor": "California Eastern Laboratories"
    },
    "4381": {
        "legal": "Comcast",
        "url": "https://www.xfinity.com/",
        "vendor": "Comcast Communications"
    },
    "4382": {
        "vendor": "IDT Technology Limited"
    },
    "4383": {
        "vendor": "Pixela Corporation"
    },
    "4384": {
        "vendor": "TiVo, Inc."
    },
    "4385": {
        "vendor": "Fidure Corp."
    },
    "4386": {
        "vendor": "Marvell Semiconductor, Inc."
    },
    "4387": {
        "vendor": "Wasion Group Limited"
    },
    "4388": {
        "legal": "Jasco Products Company LLC"
    },
    "4389": {
        "vendor": "Shenzhen Kaifa Technology (Chengdu) Co., Ltd."
    },
    "4390": {
        "vendor": "Netcomm Wireless Limited"
    },
    "4391": {
        "vendor": "Define Instruments Limited"
    },
    "4392": {
        "vendor": "In Home Displays Ltd."
    },
    "4393": {
        "vendor": "Miele  and  Cie. KG"
    },
    "4394": {
        "vendor": "Televes S.A."
    },
    "4395": {
        "vendor": "Labelec"
    },
    "4396": {
        "vendor": "China Electronics Standardization Institute"
    },
    "4397": {
        "vendor": "Vectorform, LLC"
    },
    "4398": {
        "vendor": "Busch-Jaeger Elektro"
    },
    "4399": {
        "vendor": "Redpine Signals, Inc."
    },
    "4400": {
        "vendor": "Bridges Electronic Technology Pty Ltd."
    },
    "4401": {
        "vendor": "Sercomm"
    },
    "4402": {
        "vendor": "WSH GmbH wirsindheller"
    },
    "4403": {
        "vendor": "Bosch Security Systems, Inc."
    },
    "4404": {
        "vendor": "eZEX Corporation"
    },
    "4405": {
        "legal": "dresden elektronik ingenieurtechnik gmbh",
        "url": "https://www.dresden-elektronik.de",
        "vendor": "dresden elektronik"
    },
    "4406": {
        "vendor": "MEAZON S.A."
    },
    "4407": {
        "vendor": "Crow Electronic Engineering Ltd."
    },
    "4408": {
        "vendor": "Harvard Engineering Plc"
    },
    "4409": {
        "vendor": "Andson(Beijing) Technology CO.,Ltd"
    },
    "4410": {
        "vendor": "Adhoco AG"
    },
    "4411": {
        "vendor": "Waxman Consumer Products Group, Inc."
    },
    "4412": {
        "vendor": "Owon Technology, Inc."
    },
    "4413": {
        "vendor": "Hitron Technologies, Inc."
    },
    "4414": {
        "vendor": "Scemtec Hard - und Software fur Mess - und Steuerungstechnik GmbH"
    },
    "4415": {
        "vendor": "Webee LLC"
    },
    "4416": {
        "vendor": "Grid2Home Inc"
    },
    "4417": {
        "vendor": "Telink Micro"
    },
    "4418": {
        "vendor": "Jasmine Systems, Inc."
    },
    "4419": {
        "vendor": "Bidgely"
    },
    "4420": {
        "vendor": "Lutron"
    },
    "4421": {
        "vendor": "IJENKO"
    },
    "4422": {
        "vendor": "Starfield Electronic Ltd."
    },
    "4423": {
        "vendor": "TCP, Inc."
    },
    "4424": {
        "vendor": "Rogers Communications Partnership"
    },
    "4425": {
        "vendor": "Cree, Inc."
    },
    "4426": {
        "vendor": "Robert Bosch LLC"
    },
    "4427": {
        "vendor": "Ibis Networks, Inc."
    },
    "4428": {
        "vendor": "Quirky, Inc."
    },
    "4429": {
        "vendor": "Efergy Technologies Limited"
    },
    "4430": {
        "vendor": "SmartLabs, Inc."
    },
    "4431": {
        "vendor": "Everspring Industry Co., Ltd."
    },
    "4432": {
        "vendor": "Swann Communications Ptl Ltd."
    },
    "4433": {
        "vendor": "Soneter"
    },
    "4434": {
        "vendor": "Samsung SDS"
    },
    "4435": {
        "vendor": "Uniband Electronic Corporation"
    },
    "4436": {
        "vendor": "Accton Technology Corporation"
    },
    "4437": {
        "vendor": "Bosch Thermotechnik GmbH"
    },
    "4438": {
        "vendor": "Wincor Nixdorf Inc."
    },
    "4439": {
        "vendor": "Ohsung Electronics"
    },
    "4440": {
        "vendor": "Zen Within, Inc."
    },
    "4441": {
        "vendor": "Tech4home, Lda."
    },
    "4442": {
        "legal": "Nanoleaf Ltd.",
        "url": "https://nanoleaf.me",
        "vendor": "Nanoleaf"
    },
    "4443": {
        "vendor": "Keen Home, Inc."
    },
    "4444": {
        "vendor": "Poly-Control APS"
    },
    "4445": {
        "vendor": "Eastfield Lighting Co., Ltd Shenzhen"
    },
    "4446": {
        "vendor": "IP Datatel, Inc."
    },
    "4447": {
        "legal": "Lumi United Technology Co., Ltd.",
        "url": "https://www.aqara.com/",
        "vendor": "Aqara"
    },
    "4448": {
        "legal": "Sengled Co., Ltd.",
        "vendor": "Sengled"
    },
    "4449": {
        "vendor": "Remote Solution Co., Ltd."
    },
    "4450": {
        "vendor": "ABB Genway Xiamen Electrical Equipment Co., Ltd."
    },
    "4451": {
        "vendor": "Zhejiang Rexense Tech"
    },
    "4452": {
        "vendor": "ForEE Technology"
    },
    "4453": {
        "vendor": "Open Access Technology International."
    },
    "4454": {
        "legal": "Innr Lighting B.V.",
        "url": "https://www.innr.com",
        "vendor": "Innr"
    },
    "4455": {
        "vendor": "Techworld Industries"
    },
    "4456": {
        "legal": "Leedarson IoT Technology Inc.",
        "vendor": "Leedarson"
    },
    "4457": {
        "vendor": "Arzel Zoning"
    },
    "4458": {
        "vendor": "Holley Technology"
    },
    "4459": {
        "vendor": "Beldon Technologies"
    },
    "4460": {
        "vendor": "Flextronics"
    },
    "4461": {
        "vendor": "Shenzhen Meian"
    },
    "4462": {
        "vendor": "Lowes"
    },
    "4463": {
        "vendor": "Sigma Connectivity"
    },
    "4465": {
        "vendor": "Wulian"
    },
    "4466": {
        "vendor": "Plugwise B.V."
    },
    "4467": {
        "vendor": "Titan Products"
    },
    "4468": {
        "vendor": "Ecospectral"
    },
    "4469": {
        "legal": "D-Link Corporation",
        "vendor": "D-Link"
    },
    "4470": {
        "vendor": "Technicolor Home USA"
    },
    "4471": {
        "vendor": "Opple Lighting"
    },
    "4472": {
        "legal": "WNC Corporation"
    },
    "4473": {
        "vendor": "QMotion Shades"
    },
    "4474": {
        "legal": "Insta GmbH",
        "url": "https://www.insta.de"
    },
    "4475": {
        "vendor": "Shanghai Vancount"
    },
    "4476": {
        "legal": "IKEA of Sweden AB",
        "url": "https://www.ikea.com/",
        "vendor": "IKEA of Sweden"
    },
    "4477": {
        "vendor": "RT-RK"
    },
    "4478": {
        "legal": "Shenzhen Feibit Electronic Technology Co.,Ltd",
        "url": "http://www.feibit.com",
        "vendor": "Feibit"
    },
    "4479": {
        "vendor": "EuControls"
    },
    "4480": {
        "vendor": "Telkonet"
    },
    "4481": {
        "vendor": "Thermal Solution Resources"
    },
    "4482": {
        "vendor": "PomCube"
    },
    "4483": {
        "vendor": "Ei Electronics"
    },
    "4484": {
        "vendor": "Optoga"
    },
    "4485": {
        "vendor": "Stelpro"
    },
    "4486": {
        "vendor": "Lynxus Technologies Corp."
    },
    "4487": {
        "vendor": "Semiconductor Components"
    },
    "4488": {
        "legal": "TP-Link Systems Inc.",
        "url": "https://www.tp-link.com",
        "vendor": "TP-Link"
    },
    "4489": {
        "legal": "Ledvance GmbH",
        "vendor": "LEDVANCE"
    },
    "4490": {
        "vendor": "Nortek"
    },
    "4491": {
        "vendor": "iRevo/Assa Abbloy Korea"
    },
    "4492": {
        "legal": "Midea Group"
    },
    "4493": {
        "vendor": "ZF Friedrichshafen"
    },
    "4494": {
        "vendor": "Checkit"
    },
    "4495": {
        "vendor": "Aclara"
    },
    "4496": {
        "vendor": "Nokia"
    },
    "4497": {
        "vendor": "Goldcard High-tech Co., Ltd."
    },
    "4498": {
        "vendor": "George Wilson Industries Ltd."
    },
    "4499": {
        "vendor": "EASY SAVER CO.,INC"
    },
    "4500": {
        "vendor": "ZTE Corporation"
    },
    "4501": {
        "legal": "CommScope",
        "url": "https://www.pki-center.com/"
    },
    "4502": {
        "vendor": "Reliance BIG TV"
    },
    "4503": {
        "vendor": "Insight Energy Ventures/Powerley"
    },
    "4504": {
        "vendor": "Thomas Research Products (Hubbell Lighting Inc.)"
    },
    "4505": {
        "vendor": "Li Seng Technology"
    },
    "4506": {
        "vendor": "System Level Solutions Inc."
    },
    "4507": {
        "vendor": "Matrix Labs"
    },
    "4508": {
        "vendor": "Sinope Technologies"
    },
    "4509": {
        "vendor": "Jiuzhou Greeble"
    },
    "4510": {
        "vendor": "Guangzhou Lanvee Tech. Co. Ltd."
    },
    "4511": {
        "vendor": "Venstar"
    },
    "4608": {
        "vendor": "SLV"
    },
    "4609": {
        "vendor": "Halo Smart Labs"
    },
    "4610": {
        "vendor": "Scout Security Inc."
    },
    "4611": {
        "vendor": "Alibaba China Inc."
    },
    "4612": {
        "vendor": "Resolution Products, Inc."
    },
    "4613": {
        "vendor": "Smartlok Inc."
    },
    "4614": {
        "legal": "EME Delaware Inc.",
        "vendor": "EME Americas"
    },
    "4615": {
        "vendor": "Vimar SpA"
    },
    "4616": {
        "vendor": "Universal Lighting Technologies"
    },
    "4617": {
        "legal": "Robert Bosch GmbH",
        "url": "https://www.bosch.com",
        "vendor": "Bosch"
    },
    "4618": {
        "vendor": "Accenture"
    },
    "4619": {
        "legal": "Shenzhen Heiman Technology Co., Ltd.",
        "vendor": "HEIMAN"
    },
    "4620": {
        "vendor": "Shenzhen HOMA Technology Co., Ltd."
    },
    "4621": {
        "vendor": "Vision-Electronics Technology"
    },
    "4622": {
        "vendor": "Lenovo"
    },
    "4623": {
        "vendor": "Presciense R and D"
    },
    "4624": {
        "vendor": "Shenzhen Seastar Intelligence Co., Ltd."
    },
    "4625": {
        "vendor": "Sensative AB"
    },
    "4626": {
        "vendor": "SolarEdge"
    },
    "4627": {
        "vendor": "Zipato"
    },
    "4628": {
        "vendor": "China Fire  and  Security Sensing Manufacturing (iHorn)"
    },
    "4629": {
        "vendor": "Quby BV"
    },
    "4630": {
        "vendor": "Hangzhou Roombanker Technology Co., Ltd."
    },
    "4631": {
        "legal": "Amazon.com, Inc.",
        "url": "https://www.amazon.com",
        "vendor": "Amazon Alexa"
    },
    "4632": {
        "vendor": "Paulmann Licht GmbH"
    },
    "4633": {
        "legal": "Shenzhen ORVIBO Technology Co.,  Ltd.",
        "url": "https://www.orvibo.com",
        "vendor": "ORVIBO"
    },
    "4634": {
        "vendor": "TCI Telecommunications"
    },
    "4635": {
        "vendor": "Mueller-Licht International Inc."
    },
    "4636": {
        "vendor": "Aurora Limited"
    },
    "4637": {
        "vendor": "SmartDCC"
    },
    "4638": {
        "vendor": "Shanghai UMEinfo Co. Ltd."
    },
    "4639": {
        "vendor": "carbonTRACK"
    },
    "4640": {
        "vendor": "Somfy"
    },
    "4641": {
        "vendor": "Viessmann Elektronik GmbH"
    },
    "4642": {
        "vendor": "Hildebrand Technology Ltd"
    },
    "4643": {
        "vendor": "Onkyo Technology Corporation"
    },
    "4644": {
        "legal": "Shenzhen Sunricher Technology Ltd.",
        "vendor": "Sunricher"
    },
    "4645": {
        "vendor": "Xiu Xiu Technology Co., Ltd"
    },
    "4646": {
        "vendor": "Zumtobel Group"
    },
    "4647": {
        "vendor": "Shenzhen Kaadas Intelligent Technology Co. Ltd"
    },
    "4648": {
        "vendor": "Shanghai Xiaoyan Technology Co. Ltd"
    },
    "4649": {
        "vendor": "Cypress Semiconductor"
    },
    "4650": {
        "vendor": "XAL GmbH"
    },
    "4651": {
        "vendor": "Inergy Systems LLC"
    },
    "4652": {
        "vendor": "Alfred Karcher GmbH  and  Co KG"
    },
    "4653": {
        "legal": "Aduro Technologies LLC",
        "vendor": "AduroSmart"
    },
    "4654": {
        "vendor": "Groupe Muller"
    },
    "4655": {
        "vendor": "V-Mark Enterprises Inc."
    },
    "4656": {
        "vendor": "Lead Energy AG"
    },
    "4657": {
        "vendor": "Ultimate IOT (Henan) Technology Ltd."
    },
    "4658": {
        "vendor": "Axxess Industries Inc."
    },
    "4659": {
        "vendor": "Third Reality Inc."
    },
    "4660": {
        "vendor": "DSR Corporation"
    },
    "4661": {
        "vendor": "Guangzhou Vensi Intelligent Technology Co. Ltd."
    },
    "4662": {
        "legal": "Schlage Lock Company LLC",
        "vendor": "Allegion"
    },
    "4663": {
        "vendor": "Net2Grid"
    },
    "4664": {
        "vendor": "Airam Electric Oy Ab"
    },
    "4665": {
        "legal": "Immax WPB CZ, s.r.o.",
        "vendor": "Immax"
    },
    "4666": {
        "vendor": "ZIV Automation"
    },
    "4667": {
        "vendor": "HangZhou iMagicTechnology Co., Ltd"
    },
    "4668": {
        "vendor": "Xiamen Leelen Technology Co. Ltd."
    },
    "4669": {
        "vendor": "Overkiz SAS"
    },
    "4670": {
        "vendor": "Flonidan A/S"
    },
    "4671": {
        "vendor": "HDL Automation Co., Ltd."
    },
    "4672": {
        "vendor": "Ardomus Networks Corporation"
    },
    "4673": {
        "legal": "Samjin Co.,Ltd",
        "vendor": "Samjin"
    },
    "4674": {
        "vendor": "FireAngel Safety Technology plc"
    },
    "4675": {
        "vendor": "Indra Sistemas, S.A."
    },
    "4676": {
        "vendor": "Shenzhen JBT Smart Lighting Co., Ltd."
    },
    "4677": {
        "vendor": "GE Lighting  and  Current"
    },
    "4678": {
        "vendor": "Danfoss A/S"
    },
    "4679": {
        "vendor": "NIVISS PHP Sp. z o.o. Sp.k."
    },
    "4680": {
        "vendor": "Shenzhen Fengliyuan Energy Conservating Technology Co. Ltd"
    },
    "4681": {
        "vendor": "NEXELEC"
    },
    "4682": {
        "vendor": "Sichuan Behome Prominent Technology Co., Ltd"
    },
    "4683": {
        "vendor": "Fujian Star-net Communication Co., Ltd."
    },
    "4684": {
        "vendor": "Toshiba Visual Solutions Corporation"
    },
    "4685": {
        "vendor": "Latchable, Inc."
    },
    "4686": {
        "vendor": "L and S Deutschland GmbH"
    },
    "4687": {
        "vendor": "Gledopto Co., Ltd."
    },
    "4688": {
        "vendor": "The Home Depot"
    },
    "4689": {
        "legal": "Neonlite",
        "vendor": "Neonlite Distribution Ltd."
    },
    "4690": {
        "vendor": "Arlo Technologies, Inc."
    },
    "4691": {
        "vendor": "Xingluo Technology Co., Ltd."
    },
    "4692": {
        "vendor": "Simon Electric (China) Co., Ltd."
    },
    "4693": {
        "vendor": "Hangzhou Greatstar Industrial Co., Ltd."
    },
    "4694": {
        "vendor": "Sequentric Energy Systems, LLC"
    },
    "4695": {
        "vendor": "Solum Co., Ltd."
    },
    "4696": {
        "vendor": "Eaglerise Electric  and  Electronic (China) Co., Ltd."
    },
    "4697": {
        "vendor": "Fantem Technologies (Shenzhen) Co., Ltd."
    },
    "4698": {
        "vendor": "Yunding Network Technology (Beijing) Co., Ltd."
    },
    "4699": {
        "vendor": "Atlantic Group"
    },
    "4700": {
        "vendor": "Xiamen Intretech, Inc."
    },
    "4701": {
        "legal": "Tuya Global Inc.",
        "vendor": "Tuya"
    },
    "4702": {
        "vendor": "Dnake (Xiamen) Intelligent Technology Co., Ltd."
    },
    "4703": {
        "vendor": "Niko nv"
    },
    "4704": {
        "vendor": "Emporia Energy"
    },
    "4705": {
        "vendor": "Sikom AS"
    },
    "4706": {
        "vendor": "AXIS Labs, Inc."
    },
    "4707": {
        "vendor": "Current Products Corporation"
    },
    "4708": {
        "vendor": "MeteRSit SRL"
    },
    "4709": {
        "vendor": "HORNBACH Baumarkt AG"
    },
    "4710": {
        "vendor": "DiCEworld s.r.l. a socio unico"
    },
    "4711": {
        "legal": "ARC Technology Co., Ltd. "
    },
    "4712": {
        "vendor": "Hangzhou Konke Information Technology Co., Ltd."
    },
    "4713": {
        "vendor": "SALTO Systems S.L."
    },
    "4714": {
        "vendor": "Shenzhen Shyugj Technology Co., Ltd"
    },
    "4715": {
        "vendor": "Brayden Automation Corporation"
    },
    "4716": {
        "vendor": "Environexus Pty. Ltd."
    },
    "4717": {
        "vendor": "Eltra nv/sa"
    },
    "4718": {
        "legal": "Xiaomi Communications Co., Ltd.",
        "url": "https://iot.mi.com",
        "vendor": "Xiaomi"
    },
    "4719": {
        "vendor": "Shanghai Shuncom Electronic Technology Co., Ltd."
    },
    "4720": {
        "vendor": "Voltalis S.A"
    },
    "4721": {
        "vendor": "FEELUX Co., Ltd."
    },
    "4722": {
        "vendor": "SmartPlus Inc."
    },
    "4723": {
        "vendor": "Halemeier GmbH"
    },
    "4724": {
        "legal": "Trust International BV"
    },
    "4725": {
        "vendor": "Duke Energy Business Services LLC"
    },
    "4726": {
        "vendor": "Calix, Inc."
    },
    "4727": {
        "vendor": "ADEO"
    },
    "4728": {
        "vendor": "Connected Response Limited"
    },
    "4729": {
        "vendor": "StroyEnergoKom, Ltd."
    },
    "4730": {
        "vendor": "Lumitech Lighting Solution GmbH"
    },
    "4731": {
        "vendor": "Verdant Environmental Technologies"
    },
    "4732": {
        "vendor": "Alfred International Inc."
    },
    "4733": {
        "vendor": "Sansi LED Lighting co., LTD."
    },
    "4734": {
        "vendor": "Mindtree Limited"
    },
    "4735": {
        "legal": "Nordic Semiconductor ASA",
        "url": "https://www.nordicsemi.com"
    },
    "4736": {
        "legal": "Siterwell Electronics Co., Limited",
        "vendor": "Siterwell"
    },
    "4737": {
        "vendor": "Briloner Leuchten GmbH  and  Co. KG"
    },
    "4738": {
        "legal": "Shenzhen SEI Technology Co., Ltd.",
        "url": "https://seirobotics.net/",
        "vendor": "SEI"
    },
    "4739": {
        "vendor": "Copper Labs, Inc."
    },
    "4740": {
        "vendor": "Delta Dore"
    },
    "4741": {
        "legal": "Hager Controls SAS",
        "vendor": "Hager Group"
    },
    "4742": {
        "legal": "SHENZHEN Coolkit Technology CO.,LTD.",
        "url": "https://www.coolkit.cn/",
        "vendor": "CoolKit"
    },
    "4743": {
        "vendor": "Hangzhou Sky-Lighting Co., Ltd."
    },
    "4744": {
        "vendor": "E.ON SE"
    },
    "4745": {
        "legal": "Lidl Stiftung & Co. KG"
    },
    "4746": {
        "legal": "Sichuan Changhong Neonet Technologies Co.,Ltd. ",
        "url": "https://www.neo-net.com/",
        "vendor": "Changhong Network"
    },
    "4747": {
        "vendor": "NodOn"
    },
    "4748": {
        "vendor": "Jiangxi Innotech Technology Co., Ltd."
    },
    "4749": {
        "vendor": "Mercator Pty Ltd"
    },
    "4750": {
        "vendor": "Beijing Ruying Tech Limited"
    },
    "4751": {
        "legal": "EGLO Leuchten GmbH",
        "url": "https://www.eglo.com/en/",
        "vendor": "EGLO"
    },
    "4752": {
        "vendor": "Pietro Fiorentini S.p.A"
    },
    "4753": {
        "vendor": "Zehnder Group Vaux-Andigny"
    },
    "4754": {
        "vendor": "BRK Brands, Inc."
    },
    "4755": {
        "vendor": "Askey Computer Corp."
    },
    "4756": {
        "vendor": "PassiveBolt, Inc."
    },
    "4757": {
        "legal": "FRITZ! GmbH",
        "url": "https://fritz.com",
        "vendor": "FRITZ!"
    },
    "4758": {
        "vendor": "Ningbo Suntech Lighting Technology Co., Ltd"
    },
    "4759": {
        "vendor": "Société en Commandite Stello"
    },
    "4760": {
        "vendor": "Vivint Smart Home"
    },
    "4761": {
        "vendor": "Namron AS"
    },
    "4762": {
        "legal": "DeltaDore Rademacher GmbH",
        "url": "https://www.rademacher.de/",
        "vendor": "Delta Dore Rademacher"
    },
    "4763": {
        "vendor": "OMO Systems LTD"
    },
    "4764": {
        "vendor": "Siglis AG"
    },
    "4765": {
        "vendor": "IMHOTEP CREATION"
    },
    "4766": {
        "vendor": "icasa"
    },
    "4767": {
        "legal": "Assa Abloy Level LLC",
        "url": "https://level.co",
        "vendor": "Level Home"
    },
    "4864": {
        "vendor": "TIS Control Limited"
    },
    "4865": {
        "vendor": "Radisys India Pvt. Ltd."
    },
    "4866": {
        "vendor": "Veea Inc."
    },
    "4867": {
        "vendor": "FELL Technology AS"
    },
    "4868": {
        "vendor": "Sowilo Design Services, Ltd."
    },
    "4869": {
        "vendor": "Lexi Devices, Inc."
    },
    "4870": {
        "vendor": "Lifi Labs INC. dba LIFX"
    },
    "4871": {
        "vendor": "GRUNDFOS Holding A/S"
    },
    "4872": {
        "vendor": "SOURCING  and  CREATION"
    },
    "4873": {
        "vendor": "Kraken Technologies Ltd"
    },
    "4874": {
        "legal": "Eve Systems GmbH",
        "url": "https://www.evehome.com",
        "vendor": "Eve"
    },
    "4875": {
        "vendor": "LITE-ON TECHNOLOGY CORPORATION"
    },
    "4876": {
        "legal": "EVVR ApS",
        "url": "https://evvr.io",
        "vendor": "EVVR"
    },
    "4877": {
        "legal": "Bouffalo Lab (Nanjing) Co., Ltd.",
        "url": "https://www.bouffalolab.com/",
        "vendor": "BouffaloLab"
    },
    "4878": {
        "vendor": "Wyze Labs, Inc."
    },
    "4879": {
        "vendor": "Z-Wave Europe GmbH"
    },
    "4880": {
        "vendor": "AEOTEC LIMITED"
    },
    "4881": {
        "vendor": "NGSTB Company Limited"
    },
    "4882": {
        "legal": "Qingdao Yeelink Information Technology Co., Ltd.",
        "url": "https://en.yeelight.com/#",
        "vendor": "Yeelight"
    },
    "4883": {
        "vendor": "E-Smart Home Automation Systems Limited"
    },
    "4884": {
        "vendor": "Fibar Group S.A."
    },
    "4885": {
        "vendor": "Prolitech GmbH"
    },
    "4886": {
        "legal": "Realtek Semiconductor Corp.",
        "url": "https://www.realtek.com/",
        "vendor": "Realtek"
    },
    "4887": {
        "vendor": "Logitech"
    },
    "4888": {
        "vendor": "Piaro, Inc."
    },
    "4889": {
        "legal": "Mitsubishi Electric US, Inc.",
        "vendor": "Mitsubishi Electric US"
    },
    "4890": {
        "legal": "Resideo Technologies, Inc.",
        "url": "https://www.resideo.com/",
        "vendor": "Resideo"
    },
    "4891": {
        "legal": "Espressif Systems (Shanghai) Co. Ltd.",
        "url": "https://www.espressif.com",
        "vendor": "Espressif Systems"
    },
    "4892": {
        "legal": "HELLA Sonnen- und Wetterschutztechnik GmbH",
        "url": "https://www.hella.info",
        "vendor": "HELLA"
    },
    "4893": {
        "vendor": "Geberit International AG"
    },
    "4894": {
        "legal": "CAME S.p.A.",
        "url": "https://www.came.com/"
    },
    "4895": {
        "legal": "Longan Link Tech Co.,LTD",
        "url": "https://longan.link/",
        "vendor": "Longan.link"
    },
    "4896": {
        "vendor": "Phyplus Microelectronics Limited"
    },
    "4897": {
        "legal": "Shenzhen Sonoff Technologies Co.,Ltd.",
        "url": "https://sonoff.tech/",
        "vendor": "SONOFF"
    },
    "4898": {
        "vendor": "Safe4 Security Group"
    },
    "4899": {
        "vendor": "Shanghai MXCHIP Information Technology Co., Ltd."
    },
    "4900": {
        "vendor": "HDC I-Controls"
    },
    "4901": {
        "vendor": "Zuma Array Limited"
    },
    "4902": {
        "vendor": "DECELECT"
    },
    "4903": {
        "legal": "Mill International AS"
    },
    "4904": {
        "vendor": "HomeWizard BV"
    },
    "4905": {
        "vendor": "Shenzhen Topband Co., Ltd"
    },
    "4906": {
        "vendor": "Pressac Communications Ltd"
    },
    "4907": {
        "vendor": "Origin Wireless, Inc."
    },
    "4908": {
        "vendor": "Connecte AS"
    },
    "4909": {
        "vendor": "YOKIS"
    },
    "4910": {
        "legal": "Xiamen Yankon Energetic Lighting Co., Ltd.",
        "vendor": "Energetic"
    },
    "4911": {
        "legal": "Yandex LLC",
        "vendor": "Yandex"
    },
    "4912": {
        "vendor": "Critical Software S.A."
    },
    "4913": {
        "vendor": "Nortek Control"
    },
    "4914": {
        "vendor": "BrightAI"
    },
    "4915": {
        "legal": "Becker Antriebe GmbH",
        "url": "https://www.becker-antriebe.com/",
        "vendor": "Becker Antriebe"
    },
    "4916": {
        "legal": "Shenzhen TCL New Technology Co.,LTD.",
        "vendor": "tcl-vendor"
    },
    "4917": {
        "legal": "Dexatek Technology Ltd",
        "vendor": "Dexatek Technology"
    },
    "4918": {
        "vendor": "Elelabs International Limited"
    },
    "4919": {
        "vendor": "Datek Wireless AS"
    },
    "4920": {
        "vendor": "ALDES"
    },
    "4921": {
        "legal": "GE Lighting, a Savant company",
        "url": "https://www.gelighting.com/"
    },
    "4922": {
        "vendor": "Ariston Thermo Group"
    },
    "4923": {
        "legal": "WAREMA Renkhoff SE",
        "url": "https://www.warema.com"
    },
    "4924": {
        "vendor": "VTech Holdings Limited"
    },
    "4925": {
        "vendor": "Futurehome AS"
    },
    "4926": {
        "vendor": "Cognitive Systems Corp."
    },
    "4927": {
        "legal": "ASR Microelectronics(ShenZhen)Co., Ltd.",
        "vendor": "ASR"
    },
    "4928": {
        "vendor": "Airios"
    },
    "4929": {
        "vendor": "Guangdong OPPO Mobile Telecommunications Corp., Ltd."
    },
    "4930": {
        "legal": "beken",
        "url": "http://www.bekencorp.com/",
        "vendor": "Beken Corporation"
    },
    "4931": {
        "vendor": "Corsair"
    },
    "4932": {
        "legal": "Eltako GmbH",
        "url": "https://www.eltako.com",
        "vendor": "Eltako"
    },
    "4933": {
        "legal": "Chengdu Meross Technology Co., Ltd.",
        "url": "https://www.meross.com",
        "vendor": "Meross"
    },
    "4934": {
        "legal": "Rafael Microelectronics, Inc.",
        "vendor": "Rafael"
    },
    "4935": {
        "vendor": "Aug. Winkhuas GmbH  and  Co. KG"
    },
    "4936": {
        "vendor": "Qingdao Haier Technology Co., Ltd."
    },
    "4937": {
        "legal": "Apple Inc.",
        "url": "https://www.apple.com/home-app",
        "vendor": "Apple Home"
    },
    "4938": {
        "legal": "Rollease Acmeda Inc.",
        "url": "https://www.rolleaseacmeda.com/",
        "vendor": "Rollease Acmeda"
    },
    "4939": {
        "legal": "Open Home Foundation",
        "url": "https://www.openhomefoundation.org/",
        "vendor": "Home Assistant (Open Home Foundation)"
    },
    "4940": {
        "legal": "Simon Holding"
    },
    "4941": {
        "vendor": "KD Navien"
    },
    "4942": {
        "legal": "tado GmbH",
        "url": "https://www.tado.com/",
        "vendor": "tado"
    },
    "4943": {
        "legal": "mediola - connected living AG",
        "url": "https://www.mediola.com",
        "vendor": "mediola"
    },
    "4944": {
        "vendor": "Polynhome"
    },
    "4945": {
        "legal": "HooRii Technology CO., LTD",
        "url": "https://www.hoorii.io/",
        "vendor": "HooRii Technology"
    },
    "4946": {
        "legal": "Häfele SE & Co. KG",
        "url": "https://www.hafele.com",
        "vendor": "Hafele"
    },
    "4947": {
        "vendor": "KIMIN Electronics Co., Ltd."
    },
    "4948": {
        "vendor": "Zyax AB"
    },
    "4949": {
        "vendor": "Baracoda SA"
    },
    "4950": {
        "legal": "Lennox International, Inc",
        "url": "https://www.lennox.com",
        "vendor": "Lennox"
    },
    "4951": {
        "vendor": "Teledatics Incorporated"
    },
    "4952": {
        "legal": "Top Victory Investments Limited",
        "url": "https://www.tpv-tech.com/"
    },
    "4953": {
        "legal": "GOQUAL Inc."
    },
    "4954": {
        "legal": "SIEGENIA-AUBI KG",
        "url": "https://www.siegenia.com",
        "vendor": "Siegenia Aubi KG"
    },
    "4955": {
        "vendor": "Virtual Connected Controlling System (Singapore) Pte. Ltd."
    },
    "4956": {
        "vendor": "Gigaset Communications GmbH"
    },
    "4957": {
        "legal": "Nuki Home Solutions GmbH",
        "url": "https://nuki.io",
        "vendor": "Nuki"
    },
    "4958": {
        "vendor": "Devicebook, Inc."
    },
    "4959": {
        "vendor": "Consumer 2.0 Inc. (Rently)"
    },
    "4960": {
        "vendor": "Edison Labs, Inc. (dba Orro)"
    },
    "4961": {
        "legal": "Inovelli Labs Corporation",
        "url": "https://www.inovelli.com",
        "vendor": "Inovelli"
    },
    "4962": {
        "legal": "deveritec GmbH",
        "url": "https://deveritec.de"
    },
    "4963": {
        "vendor": "Charter Communications"
    },
    "4964": {
        "vendor": "Monolithic Power Systems, Inc."
    },
    "4965": {
        "legal": "Ningbo Dooya Mechanic & Electronic Technology Co.,Ltd",
        "vendor": "Connector"
    },
    "4966": {
        "vendor": "Shenzhen SDMC Technology Co., Ltd."
    },
    "4967": {
        "vendor": "HP Inc."
    },
    "4968": {
        "vendor": "mui Lab, Inc."
    },
    "4969": {
        "vendor": "BHtronics S.r.l."
    },
    "4970": {
        "vendor": "Akuvox (Xiamen) Networks Co., Ltd."
    },
    "4971": {
        "vendor": "nami"
    },
    "4972": {
        "vendor": "Kee Tat Manufactory Holdings Limited"
    },
    "4973": {
        "vendor": "Iton Technology Corp."
    },
    "4974": {
        "vendor": "Ambi Labs Limited"
    },
    "4975": {
        "vendor": "Corporación Empresarial Altra S.L."
    },
    "4976": {
        "vendor": "Coway Co., Ltd."
    },
    "4977": {
        "vendor": "Tridonic GmbH  and  Co KG"
    },
    "4978": {
        "vendor": "innovation matters iot GmbH"
    },
    "4979": {
        "vendor": "MediaTek Inc."
    },
    "4980": {
        "vendor": "Fresco"
    },
    "4981": {
        "vendor": "Hangzhou Yaguan Technology Co., Ltd."
    },
    "4982": {
        "vendor": "Guardian Glass, LLC"
    },
    "4983": {
        "vendor": "Night Owl SP, LLC"
    },
    "4984": {
        "vendor": "Je Woo Corporation Ltd."
    },
    "4985": {
        "vendor": "Earda Technologies Co., Ltd."
    },
    "4986": {
        "vendor": "Alexa Connect Kit (ACK)"
    },
    "4987": {
        "vendor": "Amazon Basics"
    },
    "4988": {
        "vendor": "Morse Micro Inc."
    },
    "4989": {
        "vendor": "Shanghai Xiaodu Technology Limited"
    },
    "4990": {
        "vendor": "Nubert electronic GmbH"
    },
    "4991": {
        "vendor": "Shenzhen NEO Electronics Co. Ltd."
    },
    "4992": {
        "vendor": "Grimsholm Products AB"
    },
    "4993": {
        "vendor": "Amazon Prime Video"
    },
    "4994": {
        "vendor": "ION INDUSTRIES B.V."
    },
    "4995": {
        "vendor": "Ayla Networks"
    },
    "4996": {
        "vendor": "Apple Keychain"
    },
    "4997": {
        "vendor": "Lightning Semiconductor"
    },
    "4998": {
        "vendor": "Skylux NV"
    },
    "4999": {
        "vendor": "Shenzhen Qianyan Technology Ltd."
    },
    "5000": {
        "vendor": "Infineon Technologies AG"
    },
    "5001": {
        "vendor": "Shenzhen Jingxun Technology Co., Ltd."
    },
    "5002": {
        "vendor": "Nature Inc."
    },
    "5003": {
        "vendor": "WiFigarden Inc."
    },
    "5004": {
        "vendor": "Hisense Group Co. Ltd., USA"
    },
    "5005": {
        "vendor": "Nanjing Easthouse Electrical Co., Ltd."
    },
    "5006": {
        "vendor": "Ledworks SRL"
    },
    "5007": {
        "vendor": "Shina System Co., Ltd."
    },
    "5008": {
        "vendor": "Qualcomm Technologies Inc."
    },
    "5009": {
        "vendor": "Kasa (Big Field Global PTE. Ltd.)"
    },
    "5010": {
        "vendor": "Tapo (Big Field Global PTE. Ltd.)"
    },
    "5011": {
        "vendor": "Shanghai High-Flying Electronics Technology Co., Ltd."
    },
    "5012": {
        "vendor": "SigmaStar Technology Ltd."
    },
    "5013": {
        "vendor": "HOOBS Inc."
    },
    "5014": {
        "vendor": "AiDot Inc."
    },
    "5015": {
        "vendor": "Woan Technology (Shenzhen) Co., Ltd."
    },
    "5016": {
        "vendor": "Meizu Technology Co., Ltd."
    },
    "5017": {
        "vendor": "Yukai Engineering Inc."
    },
    "5018": {
        "vendor": "Qrio, Inc."
    },
    "5019": {
        "vendor": "ITIUS GmbH"
    },
    "5020": {
        "vendor": "Zemismart Technology Limited"
    },
    "5021": {
        "vendor": "LED Linear GmbH"
    },
    "5022": {
        "vendor": "Dyson Technology Limited"
    },
    "5023": {
        "vendor": "Razer Inc."
    },
    "5120": {
        "vendor": "Uascent Technology Company Limited"
    },
    "5121": {
        "vendor": "Bose Corporation"
    },
    "5122": {
        "vendor": "GOLDTek Technology Co., Ltd."
    },
    "5123": {
        "vendor": "Arlec Australia Pty. Ltd."
    },
    "5124": {
        "vendor": "Shenzhen Phaten Technology Co., Ltd."
    },
    "5125": {
        "vendor": "Ecovacs Robotics Co., Ltd."
    },
    "5126": {
        "vendor": "Luxshare-ICT Co., Ltd."
    },
    "5127": {
        "vendor": "Jiangshu Shushi Technology Co., Ltd."
    },
    "5128": {
        "vendor": "Velux A/S"
    },
    "5129": {
        "vendor": "Shenzhen Hidin Technology Co., Ltd."
    },
    "5130": {
        "vendor": "Intertech Services AG"
    },
    "5131": {
        "vendor": "70mai Co., Ltd."
    },
    "5132": {
        "vendor": "Beijing ESWIN Computing Technology CO.,Ltd."
    },
    "5133": {
        "vendor": "Photon Sail Technologies Pte. Ltd."
    },
    "5134": {
        "vendor": "WiDom SRL"
    },
    "5135": {
        "vendor": "Sagemcom SAS"
    },
    "5136": {
        "vendor": "Quectel Wireless Solutions Co., Ltd."
    },
    "5137": {
        "vendor": "Freedompro S.r.l."
    },
    "5138": {
        "vendor": "Disign Incorporated"
    },
    "5139": {
        "vendor": "1Home Solutions GmbH"
    },
    "5140": {
        "vendor": "StreamUnlimited Engineering GmbH"
    },
    "5141": {
        "vendor": "Caveman (Nanoleaf)"
    },
    "5142": {
        "vendor": "Umbra (Nanoleaf)"
    },
    "5143": {
        "vendor": "Konnected Inc."
    },
    "5144": {
        "vendor": "KLite (Signify)"
    },
    "5145": {
        "vendor": "Lorex Technology Inc."
    },
    "5146": {
        "vendor": "RATOC Systems, Inc"
    },
    "5147": {
        "vendor": "Rang Dong Light Source  and  VacuumFlask Joint Stock Company"
    },
    "5148": {
        "vendor": "Shenzhen Sibo Zhilian Technology Co., Ltd."
    },
    "5149": {
        "vendor": "Secuyou APS"
    },
    "5150": {
        "vendor": "TUO Accessories LLC"
    },
    "5151": {
        "vendor": "DUCTECH Co., Ltd"
    },
    "5152": {
        "vendor": "EcoFlow Inc."
    },
    "5153": {
        "vendor": "Kwikset"
    },
    "5154": {
        "vendor": "Zhuhai HiVi Technology Co., Ltd."
    },
    "5155": {
        "vendor": "Feit Electric Company, Inc."
    },
    "5156": {
        "vendor": "Alarm.com Incorporated"
    },
    "5157": {
        "vendor": "Hangzhou BroadLink Technology Co., Ltd."
    },
    "5158": {
        "vendor": "ELE (Group) Co., Ltd."
    },
    "5159": {
        "vendor": "Hama GmbH  and  Co. KG"
    },
    "5160": {
        "vendor": "Shenzhen Aimore .Co .,Ltd"
    },
    "5161": {
        "vendor": "Albrecht Jung GmbH  and  Co. KG"
    },
    "5162": {
        "vendor": "Hitachi Global Life Solutions, Inc."
    },
    "5163": {
        "vendor": "Beijing Renhejia Technology Co., Ltd"
    },
    "5164": {
        "vendor": "vivo Mobile Communication Co., Ltd."
    },
    "5165": {
        "vendor": "Zhongshan QIHANG Electronic Technology Co."
    },
    "5166": {
        "vendor": "Shenzhen Sowye Technology CO.,Ltd"
    },
    "5167": {
        "vendor": "Shenzhen QIACHIP Wireless Ecommerce Co."
    },
    "5168": {
        "vendor": "L-TRADE GROUP SP z.o.o."
    },
    "5169": {
        "vendor": "Daikin Industries, Ltd."
    },
    "5170": {
        "vendor": "ELKO EP, s.r.o."
    },
    "5171": {
        "vendor": "MOMAX Technology (Hong Kong) Limited"
    },
    "5172": {
        "vendor": "Hangzhou Ezviz Network Co., Ltd."
    },
    "5173": {
        "vendor": "Granite River Labs"
    },
    "5174": {
        "vendor": "SinuxSoft Inc."
    },
    "5175": {
        "vendor": "ACCEL LAB Ltd."
    },
    "5176": {
        "vendor": "Xiamen Topstar Lighting Co.,Ltd"
    },
    "5177": {
        "vendor": "Vaillant Group"
    },
    "5178": {
        "vendor": "YoSmart Inc."
    },
    "5179": {
        "vendor": "Amina Charging AS"
    },
    "5180": {
        "vendor": "Athom B.V."
    },
    "5181": {
        "vendor": "Shenzhen Champon Technology Co., Ltd"
    },
    "5182": {
        "vendor": "Acer Inc."
    },
    "5183": {
        "vendor": "Vestel Elektronik Sanayi ve Ticaret A.S."
    },
    "5184": {
        "vendor": "VerLuce"
    },
    "5185": {
        "vendor": "Shenzhen Snowball Technology Co., Ltd."
    },
    "5186": {
        "vendor": "REHAU Group"
    },
    "5187": {
        "vendor": "GoodsiQ"
    },
    "5188": {
        "vendor": "Last lock Inc."
    },
    "5189": {
        "vendor": "Finesse Decor"
    },
    "5190": {
        "vendor": "Take As Global, SL"
    },
    "5191": {
        "vendor": "Honor Device Co., Ltd."
    },
    "5192": {
        "vendor": "LivingStyle Enterprises Limited"
    },
    "5193": {
        "vendor": "ZUTTO TECHNOLOGIES"
    },
    "5194": {
        "vendor": "Sensibo Ltd."
    },
    "5195": {
        "vendor": "Kohler Company"
    },
    "5196": {
        "vendor": "TrustAsia Technologies, Inc."
    },
    "5197": {
        "vendor": "Atios AG"
    },
    "5198": {
        "vendor": "Sense Labs, Inc."
    },
    "5199": {
        "vendor": "Assa Abloy AB"
    },
    "5200": {
        "vendor": "GM Global Technology Operations LLC"
    },
    "5201": {
        "vendor": "JetHome"
    },
    "5202": {
        "vendor": "Big Ass Fans"
    },
    "5203": {
        "vendor": "Gumax BV"
    },
    "5204": {
        "vendor": "Yardi Systems Inc."
    },
    "5205": {
        "vendor": "Deutsche Telekom AG"
    },
    "5206": {
        "vendor": "Sensirion AG"
    },
    "5207": {
        "vendor": "Hangzhou Wistar Mechanical  and  Electric Technology Co., Ltd"
    },
    "5208": {
        "vendor": "Wilhelm Koch GmbH "
    },
    "5209": {
        "vendor": "Shenzhen iComm Semiconductor Co., Ltd."
    },
    "5210": {
        "vendor": "British Telecommunications plc"
    },
    "5211": {
        "vendor": "Remotec Technology Ltd."
    },
    "5212": {
        "vendor": "Pin Genie, Inc. DBA Lockly"
    },
    "5213": {
        "vendor": "Hosiden Corporation"
    },
    "5214": {
        "vendor": "Deako, Inc."
    },
    "5215": {
        "vendor": "Good Way Technology Co., Ltd."
    },
    "5216": {
        "vendor": "Zhuhai Ruran Intelligent Technology Co., LTD (Meizu)"
    },
    "5217": {
        "vendor": "Xinda Asset Management (Shenzhen) Co.,Ltd."
    },
    "5218": {
        "vendor": "Chengdu Energy Magic Cube Technology Co., Ltd"
    },
    "5219": {
        "vendor": "Eberle Controls GmbH"
    },
    "5220": {
        "vendor": "Opulinks Technology"
    },
    "5221": {
        "vendor": "Hunter Douglas Group"
    },
    "5222": {
        "vendor": "Hangzhou Hemos Lighting Company Limited"
    },
    "5223": {
        "vendor": "OTODO SAS"
    },
    "5224": {
        "vendor": "Anona Security Technology Limited"
    },
    "5225": {
        "vendor": "Loxone Electronics GmbH"
    },
    "5226": {
        "vendor": "Intecular LLC"
    },
    "5227": {
        "vendor": "Aixlink Ltd."
    },
    "5228": {
        "vendor": "Shenzhen Jinjie Technology Co.,Ltd."
    },
    "5229": {
        "vendor": "Polyaire Pty Ltd"
    },
    "5230": {
        "vendor": "Shenzhen PINXUAN Trading Co."
    },
    "5231": {
        "vendor": "SmartWing Home LLC"
    },
    "5232": {
        "vendor": "Shenzhen Hope Microelectronics Co., Ltd."
    },
    "5233": {
        "vendor": "Commax"
    },
    "5234": {
        "vendor": "Zhejiang Jiecang Linear Motion Technology Co.,Ltd"
    },
    "5235": {
        "vendor": "Shenzhen Lelight technology Co.lt"
    },
    "5236": {
        "vendor": "Shenzhen Ruomu Zhilian Technology Co., Ltd."
    },
    "5237": {
        "vendor": "Cable Television Laboratories, Inc. dba CableLabs"
    },
    "5238": {
        "vendor": "Harman International"
    },
    "5239": {
        "vendor": "Shenzhen Multi IR Technology Co.,Ltd"
    },
    "5240": {
        "vendor": "APYNOV"
    },
    "5241": {
        "vendor": "Browan Communications Inc."
    },
    "5242": {
        "vendor": "Shenzhen Realwe Innovation Technology Co., Ltd."
    },
    "5243": {
        "vendor": "Lumiflow INC"
    },
    "5244": {
        "vendor": "SHENZHEN SHENAN YANGGUANG ELECTRONICS CO., LTD."
    },
    "5245": {
        "vendor": "Wenzhou Morning Electronics Co., Ltd."
    },
    "5246": {
        "vendor": "MIWA Lock Co., Ltd."
    },
    "5247": {
        "vendor": "U-tec Group Inc."
    },
    "5248": {
        "vendor": "Beijing Roborock Technology Co., Ltd."
    },
    "5249": {
        "vendor": "Shenzhen Xenon Industrial Ltd"
    },
    "5250": {
        "vendor": "Guangzhou Lingqu Electronic Technology Co., Ltd"
    },
    "5251": {
        "vendor": "Shenzhen Jijia Intelligent Technology Co., Ltd."
    },
    "5252": {
        "vendor": "CANDY HOUSE, Inc."
    },
    "5253": {
        "vendor": "ELIT Scandinavia ApS"
    },
    "5254": {
        "vendor": "Infibrite Inc"
    },
    "5255": {
        "vendor": "Whirlpool Corp."
    },
    "5256": {
        "vendor": "Shortcut Labs (Flic)"
    },
    "5257": {
        "vendor": "INTEREL BUILDING AUTOMATION"
    },
    "5258": {
        "vendor": "Occhio GmbH"
    },
    "5259": {
        "vendor": "Samraj Technologies Limited"
    },
    "6548": {
        "vendor": "Gewiss S.p.A."
    },
    "10132": {
        "vendor": "Climax Technology Co., Ltd."
    },
    "24582": {
        "vendor": "Google LLC"
    }
}

			let vendor_name = ''
			vendor_id = '' + vendor_id;
			if(vendor_id.length && typeof matter_vendors_lookup[vendor_id] != 'undefined'){
				
				if(typeof matter_vendors_lookup[vendor_id]['vendor'] == 'string'){
					vendor_name = matter_vendors_lookup[vendor_id]['vendor'];
				}
				if(typeof matter_vendors_lookup[vendor_id]['legal'] == 'string'){
					if(vendor_name != ''){
						vendor_name = vendor_name + ' a.k.a. ';
					}
					vendor_name = vendor_name + matter_vendors_lookup[vendor_id]['legal'];
				}
				if(vendor_name == '' && typeof matter_vendors_lookup[vendor_id]['url'] == 'string'){
					vendor_name = matter_vendors_lookup[vendor_id]['url'];
				}
			}
			return vendor_name;
		}
		
		
		
		
		generate_map(){
			
            const map_container = this.view.querySelector('#extension-matter-adapter-viz-graph-container');

            if(!map_container){
                if(this.debug){
                    console.warn("matter debug: generate_map:  could not find map_container element")
                }
                return
            }
            //map_container.innerHTML = '';
	
			
            if(this.debug){
                console.log("\n\n\n___________");
                //console.log("generate_map:  this.general_diagnostics: \n\n", JSON.stringify(this.general_diagnostics,null,4), "\n\n"); // is now part of thread_diagnostics
                console.log("generate_map:  this.thread_diagnostics: \n\n", JSON.stringify(this.thread_diagnostics,null,4), "\n\n");
                console.log("generate_map:  this.general_diagnostics: \n\n", JSON.stringify(this.general_diagnostics,null,4), "\n\n");
                console.log("generate_map:  this.all_things: ", this.all_things);
            }

            const this_debug = this.debug;


            const thread_id_index = 0;
            
            


/*
__NeighborTableStruct__

ExtAddress: 17759xxxxx
Age: 5
Rloc16: 3772
LinkFrameCounter: 54673
MleFrameCounter: 7519
Lqi: 3
AverageRssi: -52
LastRssi: -53
FrameErrorRate: 0
MessageErrorRate: 0
RxOnWhenIdle: TRUE
FullThreadDevice: TRUE
FullNetworkData: TRUE
IsChild: FALSE

# https://community.silabs.com/s/question/0D5Vm000006yjdHKAQ/how-to-map-extaddress-to-matter-node-id?language=en_US

# https://github.com/SiliconLabsSoftware/matter_sdk/blob/11813660464759af3765790d21b95953e9b21797/src/app/clusters/thread-network-diagnostics-server/ThreadNetworkDiagnosticsProvider.cpp#L217


I think issue is resolved. 
The ExtAddress is actually matching the Thread MAC address of the node and that information can be found and matched.

AI says:
A Thread network's ExtAddress is a 64-bit IEEE EUI-64 identifier that can be derived from a device's 48-bit MAC address by inserting ff:fe in the middle of the OUI and device-specific parts.



// Neighbourtable neighbourtable struct

<struct name="NeighborTableStruct">
      <field id="0" name="ExtAddress" type="uint64">
        <mandatoryConform/>
      </field>
      <field id="1" name="Age" type="uint32">
        <mandatoryConform/>
      </field>
      <field id="2" name="Rloc16" type="uint16">
        <mandatoryConform/>
      </field>
      <field id="3" name="LinkFrameCounter" type="uint32">
        <mandatoryConform/>
      </field>
      <field id="4" name="MleFrameCounter" type="uint32">
        <mandatoryConform/>
      </field>
      <field id="5" name="LQI" type="uint8">
        <mandatoryConform/>
        <constraint>
          <between>
            <from value="0"/>
            <to value="255"/>
          </between>
        </constraint>
      </field>
      <field id="6" name="AverageRssi" type="int8" default="null">
        <quality nullable="true"/>
        <mandatoryConform/>
        <constraint>
          <between>
            <from value="-128"/>
            <to value="0"/>
          </between>
        </constraint>
      </field>
      <field id="7" name="LastRssi" type="int8" default="null">
        <quality nullable="true"/>
        <mandatoryConform/>
        <constraint>
          <between>
            <from value="-128"/>
            <to value="0"/>
          </between>
        </constraint>
      </field>
      <field id="8" name="FrameErrorRate" type="uint8" default="0">
        <mandatoryConform/>
        <constraint>
          <between>
            <from value="0"/>
            <to value="100"/>
          </between>
        </constraint>
      </field>
      <field id="9" name="MessageErrorRate" type="uint8" default="0">
        <mandatoryConform/>
        <constraint>
          <between>
            <from value="0"/>
            <to value="100"/>
          </between>
        </constraint>
      </field>
      <field id="10" name="RxOnWhenIdle" type="bool">
        <mandatoryConform/>
      </field>
      <field id="11" name="FullThreadDevice" type="bool">
        <mandatoryConform/>
      </field>
      <field id="12" name="FullNetworkData" type="bool">
        <mandatoryConform/>
      </field>
      <field id="13" name="IsChild" type="bool">
        <mandatoryConform/>
      </field>
    </struct>


// RouteTable struct routetable

<struct name="RouteTableStruct">
      <field id="0" name="ExtAddress" type="uint64">
        <mandatoryConform/>
      </field>
      <field id="1" name="Rloc16" type="uint16">
        <mandatoryConform/>
      </field>
      <field id="2" name="RouterId" type="uint8">
        <mandatoryConform/>
      </field>
      <field id="3" name="NextHop" type="uint8">
        <mandatoryConform/>
      </field>
      <field id="4" name="PathCost" type="uint8">
        <mandatoryConform/>
      </field>
      <field id="5" name="LQIIn" type="uint8">
        <mandatoryConform/>
      </field>
      <field id="6" name="LQIOut" type="uint8">
        <mandatoryConform/>
      </field>
      <field id="7" name="Age" type="uint8">
        <mandatoryConform/>
      </field>
      <field id="8" name="Allocated" type="bool">
        <mandatoryConform/>
      </field>
      <field id="9" name="LinkEstablished" type="bool">
        <mandatoryConform/>
      </field>
    </struct>




// OperationalDatasetComponents

<struct name="OperationalDatasetComponents">
      <field id="0" name="ActiveTimestampPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="1" name="PendingTimestampPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="2" name="MasterKeyPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="3" name="NetworkNamePresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="4" name="ExtendedPanIdPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="5" name="MeshLocalPrefixPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="6" name="DelayPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="7" name="PanIdPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="8" name="ChannelPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="9" name="PskcPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="10" name="SecurityPolicyPresent" type="bool">
        <mandatoryConform/>
      </field>
      <field id="11" name="ChannelMaskPresent" type="bool">
        <mandatoryConform/>
      </field>
    </struct>





    
    // NetworkInterfaces
    "0/51/0": [
        {
        "0": "CandleThread",
        "1": true,
        "2": null,
        "3": null,
        "4": "2+fS",
        "5": [],
        "6": [
            "/T1ZGnJ==",
            "/dpqLBL==",
            "/T1ZGnJ==",
            "/oAbjnQ=="
        ],
        "7": 4
        }
    ],

    

    
    
    // ownRloc16.toString(16).toUpperCase().padStart(4, '0')

    
    
    "General Diagnostics": [
        "NetworkInterfaces",
        "ActiveHardwareFaults",
        "ActiveRadioFaults",
        "ActiveNetworkFaults",
        "RebootCount",
        "UpTime",
        "TotalOperationalHours",
        "BootReason",
        "DeviceLoadStatus",
        "ClusterRevision"
    ],
    

*/




            const get_thing_data = (thing_id) => {
                if(typeof thing_id == 'string' && thing_id.startsWith('matter-')){
                    for(let ti = 0; ti < this.all_things.length; ti++){
                        if(typeof this.all_things[ti]['href'] == 'string' && this.all_things[ti]['href'].endsWith('/' + thing_id )){
                            return this.all_things[ti];
                        }
                    }
                }
                return null;
            }

            const get_thing_title = (thing_id) => {
                const thing_details = get_thing_data(thing_id);
                if(this_debug){
                    console.log("matter debug: map: get_thing_title:  get_thing_data returned these thing_details: ", thing_details);
                }
                if(thing_details){
                    if(typeof thing_details['title'] == 'string' && thing_details['title'] != ''){
                        return thing_details['title'];
                    }
                }
                return null;
            }

            const get_thing_description = (thing_id) => {
                if(typeof this.nodez[thing_id] != 'undefined' && typeof this.nodez[thing_id]['product_name'] == 'string'){
                    return this.nodez[thing_id]['product_name'];
                }
                return null;
            }


            let all_neighbors = {};

            let thing_id_to_short_thread_id = {};
            let thing_id_to_thread_id = {};
            this.extAddrToNodeId = {};  // upper48bits -> node_id
            this.rloc16ToNodeId = {};
            this.nodeExtAddrs = {}; // Store for display: node_id -> extAddr
            this.bridgeHwAddrs = {}; // upper48bits -> bridge node_id (for all interfaces)



            //const routing_roles = ['REED','endDevice','leader','router','sleepyEndDevice','unassigned','unspecified']
            // const roleNames = { 2: 'Sleepy End Device', 3: 'End Device', 4: 'REED', 5: 'Router', 6: 'Leader' };
            const routing_roles = ['Unspecified', 'Unassigned', 'SleepyEndDevice', 'EndDevice', 'RouterEligibleEndDevice', 'Router', 'Leader', 'UnknownEnumValue'];

            let GRAPH_CONFIG = {
                title: 'Thread mesh visualizer',
                categories: {
                    'RouterEligibleEndDevice': { color: '#f2f838', dim: 'rgba(56,189,248,0.12)' }, // Router Eligible End Device
			        'EndDevice':  { color: '#24fb32', dim: 'rgba(224, 238, 34, 0.15)' },
                    'Leader':  { color: '#1872f9', dim: 'rgba(114, 202, 215, 0.15)' },
                    'Router':  { color: '#39b2d7', dim: 'rgba(114, 202, 215, 0.15)' },
                    'SleepyEndDevice':   { color: '#099759', dim: 'rgba(167,139,250,0.12)' },
                    'Unassigned':   { color: '#e98e20', dim: 'rgba(167,139,250,0.12)' },
                    'Unspecified':   { color: '#c10f21', dim: 'rgba(167,139,250,0.12)' },
                },
                nodes: [],
                links: [],
                physics: {
                    chargeStrength: -800,
                    linkDistance: 100,
                    collisionRadius: 35
                }
            }

            let short_controller_thread_id = ('' + this.my_extaddr).slice(0, 6);
            let actual_controller_thread_id = null;
            let matter_to_thread_id_lookup = {};


            const add_node = (thread_id, thing_title=null, category='Unspecified', popularity=30, description=null) => {
                for(let n = 0; n < GRAPH_CONFIG['nodes'].length; n++){
                    if(GRAPH_CONFIG['nodes'][n]['id'] == '' + thread_id){
                        //console.warn("add_node: that node was already known.  thread_id: ", thread_id);

                        if(GRAPH_CONFIG['nodes'][n]['category'] == 'Unspecified' || GRAPH_CONFIG['nodes'][n]['category'] == 'Unassigned'){
                            if(category != 'Unspecified' && category != 'Unassigned'){
                                GRAPH_CONFIG['nodes'][n]['category'] = category;
                            }
                        }
                        if(GRAPH_CONFIG['nodes'][n]['thing_title'] == 'Unknown name'){
                            if(typeof thing_title == 'string' && thing_title != 'Unknown name'){
                                GRAPH_CONFIG['nodes'][n]['thing_title'] = thing_title;
                            }
                            else{
                                for (const [key, value] of Object.entries(thing_id_to_thread_id)) {
                                    if(('' + thread_id).slice(0,6) == ('' + key).slice(0,6)){
                                        //console.warn("add_node: IMPROVE TITLE BINGO, slice match: ", thread_id, key, " -> ", value);
                                        const improved_thing_title = get_thing_title(value);
                                        if(improved_thing_title){
                                            //console.log("improved_thing_title: ", GRAPH_CONFIG['nodes'][n]['thing_title'], " -> ", improved_thing_title);
                                            GRAPH_CONFIG['nodes'][n]['thing_title'] = improved_thing_title;
                                        }
                                    }
                                    break
                                }
                            }
                        }


                        return
                    }
                }
                if(thing_title == null){
                    if(typeof thing_id_to_thread_id[thread_id] == 'string'){
                        thing_title = get_thing_title(thing_id_to_thread_id[thread_id]);
                        //console.log("add_node: thing_title from get_thing_title: ", thing_title);
                    }
                }
                if(thing_title == null){
                    thing_title = 'Unknown name';
                }

                if(description == null){
                    if(typeof thing_id_to_thread_id[thread_id] == 'string'){
                        description = get_thing_description(thing_id_to_thread_id[thread_id]);
                        //console.log("add_node: description from get_thing_description ",description);
                    }
                }
                if(description == null){
                    description = 'A node';
                }

                const thread_id_string = '' + thread_id
                if(thread_id_string.endsWith('000') && thing_title != 'Candle controller'){
                    category = 'Router'
                }

                const new_node = { 'id': thread_id_string, 'title':thing_title, 'category':category, 'popularity':popularity, 'desc':description };
                if(this.debug){
                    console.warn("\n\nmatter debug: map: ADD NODE: ADDING!: ", JSON.stringify(new_node,null,4));
                }
                //GRAPH_CONFIG['nodes'].push({ 'id': '' + thread_id });
                GRAPH_CONFIG['nodes'].push(new_node);
            }

            const add_node_link = (source,target,lqi=1) => {
                for(let gl = 0; gl < GRAPH_CONFIG['links'].length; gl++){
                    if(GRAPH_CONFIG['links'][gl]['source'] == '' + source && GRAPH_CONFIG['links'][gl]['target'] == '' + target){
                        //console.warn("add_node_link: that link was already known:  source,target: ", source,target);
                        return
                    }
                }
                if(this.debug){
                    console.warn("matter debug: map: adding a link:  source,target:",source,target);
                }
                GRAPH_CONFIG['links'].push({ 'source': '' + source, 'target': '' + target, 'strength': lqi });
            }


            
            try{
                for (const [thing_id,node_details] of Object.entries(this.thread_diagnostics)) {
                    
                    if(typeof node_details['NeighborTable'] != 'undefined' && node_details['NeighborTable'].length){

                        for (let ntt = 0; ntt < node_details['NeighborTable'].length; ntt++){
                            let early_neighbor_thread_id = '' + node_details['NeighborTable'][ntt][0];
                            if(this.debug){
                                console.log("matter debug: map: early_neighbor_thread_id: ", early_neighbor_thread_id);
                            }
                            if(typeof all_neighbors[early_neighbor_thread_id] == 'undefined'){
                                all_neighbors[early_neighbor_thread_id] = node_details['NeighborTable'][ntt];
                            } 
                            //console.log("++ raw early_neighbor_thread_id: ", early_neighbor_thread_id)
                            if(early_neighbor_thread_id.startsWith('' + short_controller_thread_id)){
                                actual_controller_thread_id = early_neighbor_thread_id;
                                if(this.debug){
                                    //console.error("\n\nRAW BINGO\n\n found actual_controller_thread_id?: ", actual_controller_thread_id, ", from short_controller_thread_id: ", short_controller_thread_id, ", from this.my_extaddr: ", this.my_extaddr);
                                }
                            }
                        }

                        if(typeof this.general_diagnostics[thing_id] != 'undefined' && typeof this.general_diagnostics[thing_id]['NetworkInterfaces'] != 'undefined'){
                            if(this.debug){
                                console.log("m-: ", this.general_diagnostics[thing_id]['NetworkInterfaces']);
                            }

                            const networkInterfaces = this.general_diagnostics[thing_id]['NetworkInterfaces'] || [];
                            if (Array.isArray(networkInterfaces)) {
                                // Find Thread interface (type 7 field = 4) or use first with hardware address
                                const threadIface = networkInterfaces.find(i => i['7'] === 4) || networkInterfaces[0];
                                if (threadIface) {
                                    const hwAddrB64 = threadIface['4']; // HardwareAddress is field 4, base64 encoded
                                    if (hwAddrB64) {
                                        // Decode base64 to get bytes, then convert to BigInt
                                        try {
                                            const bytes = atob(hwAddrB64);
                                            let extAddrInt = BigInt(0);
                                            for (let i = 0; i < bytes.length; i++) {
                                                extAddrInt = (extAddrInt << 8n) | BigInt(bytes.charCodeAt(i));
                                            }
                                            //console.log("initial extAddrInt: ", extAddrInt.toString());
                                            let short_ext_addr = extAddrInt.toString().slice(0,6);
                                            thing_id_to_short_thread_id[thing_id] = '' + short_ext_addr;//extAddrInt.toString();
                                            //thing_id_to_thread_id[extAddrInt.toString()] = thing_id;

                                            // Use upper 48 bits for matching (JSON precision loses lower 16 bits)
                                            const upper48 = (extAddrInt >> 16n).toString();
                                            this.extAddrToNodeId[upper48] = thing_id;
                                            this.nodeExtAddrs[thing_id] = {
                                                full: extAddrInt.toString(),
                                                upper48: upper48,
                                                hex: extAddrInt.toString(16).toUpperCase().padStart(16, '0')
                                            };
                                        } catch (err) {
                                            if(this.debug){
                                                console.warn('matter debug: map: caught error decoding hardware address for thing_id: ', thing_id, err);
                                            }
                                        }
                                    }
                                }
                                else{
                                    if(this.debug){
                                        console.warn('matter debug: map: no threadIface');
                                    }
                                }

                                // For bridges, store ALL hardware addresses so we can match TBR
                                // The TBR might use a different interface than the primary Thread one
                                
                                if (node_details.is_bridge) {
                                    networkInterfaces.forEach(iface => {
                                        const hwAddrB64 = iface['4'];
                                        if (hwAddrB64) {
                                            try {
                                                const bytes = atob(hwAddrB64);
                                                let extAddrInt = BigInt(0);
                                                for (let i = 0; i < bytes.length; i++) {
                                                    extAddrInt = (extAddrInt << 8n) | BigInt(bytes.charCodeAt(i));
                                                }
                                                const upper48 = (extAddrInt >> 16n).toString();
                                                this.bridgeHwAddrs[upper48] = node.node_id;
                                            } catch (e) {}
                                        }
                                    });
                                }
                            }
                        }
                    }

                    if(typeof node_details['RouteTable'] != 'undefined' && node_details['RouteTable'].length){
                        
                        // Also build RLOC16 map from route table for routers
                        const routeTable = node_details['RouteTable'] || [];
                        if (Array.isArray(routeTable)) {
                            //console.log("routeTable: ", routeTable);
                            //console.log("routeTable[0]['2']: ", routeTable[0]['2']);

                            for(let rti = 0; rti < routeTable.length; rti++){
                                let route_code = '' + routeTable[rti][0];
                                if(this.debug){
                                    console.log("matter debug: map: routeTable -> route_code: ", route_code);
                                }
                                if(route_code){
                                    route_code = '' + route_code;
                                    if(typeof all_neighbors[route_code] == 'undefined'){
                                        if(this.debug){
                                            console.log("matter debug: map: adding route_code to all_neighbours: ", route_code);
                                        }
                                        all_neighbors[route_code] = {'origin':'routeTable'}
                                    }
                                    else{
                                        if(this.debug){
                                            console.log("matter debug: map: route_code was already in all_neighbours: ", route_code);
                                        }
                                    }
                                }
                            }
                            

                            const selfEntry = routeTable.find(r => r['2'] === r['3'] && r['8'] === true);
                            //console.log("routeTable -> selfEntry: ", selfEntry);
                            if (selfEntry && selfEntry['1'] !== undefined) {
                                this.rloc16ToNodeId[selfEntry['1']] = thing_id;
                            }
                        }

                    }

                }

                for (const [ext_ad,thing_id] of Object.entries(this.extAddrToNodeId)) {
                    if(typeof thing_id_to_thread_id[thing_id] == 'undefined'){
                        thing_id_to_thread_id[thing_id] = '' + ext_ad;
                        thing_id_to_thread_id[ '' + ext_ad ] = thing_id;
                    }
                }

                if(this_debug){
                    console.warn("matter debug: map: matter_to_thread_id_lookup: ", JSON.stringify(matter_to_thread_id_lookup,null,4));
                    console.warn(" >> all_neighbors: ", all_neighbors);
                    console.log(" >> actual_controller_thread_id: ", actual_controller_thread_id);
                    console.log(" >> thing_id_to_thread_id: ", thing_id_to_thread_id);
                    console.log(" >> this.extAddrToNodeId: ",  this.extAddrToNodeId);
                    console.log(" >> this.rloc16ToNodeId: ",  this.rloc16ToNodeId);
                    console.log(" >> this.nodeExtAddrs: ",  this.nodeExtAddrs);
                    console.log(" >> this.bridgeHwAddrs: ",  this.bridgeHwAddrs);
                }
                
                
                
                

                /*
                this.extAddrToNodeId = {};  // upper48bits -> node_id
                this.rloc16ToNodeId = {};
                this.nodeExtAddrs = {}; // Store for display: node_id -> extAddr
                this.bridgeHwAddrs = {}; // upper48bits -> bridge node_id (for all interfaces)
                */
                
                
                if(actual_controller_thread_id){
                    add_node(actual_controller_thread_id,'Candle controller','Leader',100,'This Candle controller');
                }


                //create thing_id_to_thread_id lookup table
                for (const [thing_id,node_details] of Object.entries(this.thread_diagnostics)) {
                    if(typeof node_details['NeighborTable'] != 'undefined'){
                        for(let nt = 0; nt < node_details['NeighborTable'].length; nt++){
                            if(this.debug){
                                console.log("comparing neighborTable id: ", node_details.NeighborTable[nt]['0'])
                            }
                            for (const [thing_id,short_thread_id] of Object.entries(thing_id_to_short_thread_id)) {
                                //console.log("short_thread_id: ", typeof short_thread_id, short_thread_id, " =?= ", typeof node_details.NeighborTable[nt]['0'], node_details.NeighborTable[nt]['0']);
                                if(('' + node_details.NeighborTable[nt]['0']).startsWith('' +  short_thread_id)){
                                    if(this_debug){
                                        console.log("matter debug: map:   short_thread_id match: ",  short_thread_id);
                                    }
                                    thing_id_to_thread_id[thing_id] = '' + node_details['NeighborTable'][nt][0];
                                    thing_id_to_thread_id[ '' + node_details['NeighborTable'][nt][0] ] = thing_id;
                                    //if(this_debug){
                                        //console.log("matter debug: map: thing_id_to_thread_id is now:\n", JSON.stringify(thing_id_to_thread_id,null,2));
                                    //}
                                }
                            }
                        }
                    }
                    else{
                        if(this.debug){
                            console.warn("no NeighborTable in node_details[nt]: ", nt, node_details[nt]);
                        }
                    }
                }
                console.warn("\n\nfinal thing_id_to_thread_id: \n\n", JSON.stringify(thing_id_to_thread_id,null,2), "\n\n");
                
                // Create all_neighbors
                // & early add_node
                for (const [thing_id,node_details] of Object.entries(this.thread_diagnostics)) {
                    if(typeof thing_id_to_thread_id[thing_id] == 'string'){
                        const my_thread_id = thing_id_to_thread_id[thing_id];
                        
                        let node_category = 'Unspecified';
                        if(typeof node_details['RoutingRole'] == 'integer'){
                            node_category = routing_roles[node_details['RoutingRole']];
                            if(this_debug){
                                console.log("matter debug: map:  node_category,thing_id: ", node_category,thing_id);
                            }
                        }

                        if(typeof all_neighbors[my_thread_id] != 'undefined'){
                            if(typeof all_neighbors[my_thread_id]['RoutingRole'] == 'undefined'){
                                if(this_debug){
                                    console.log("matter debug: map: saving RoutingRole to all_neighbors for  thing_id,my_thread_id:", thing_id, my_thread_id);
                                }
                                all_neighbors[my_thread_id]['RoutingRole'] = node_details['RoutingRole'];
                                all_neighbors[my_thread_id]['node_category'] = node_category;
                            }
                        }

                        let thing_popularity = 30;
                        if(typeof node_details['NeighborTable'] != 'undefined'){
                            thing_popularity = 30 + node_details['NeighborTable'].length * 15;
                            if(thing_popularity > 100){
                                thing_popularity = 100;
                            }
                            else if(thing_popularity < 30){
                                thing_popularity = 30;
                            }
                        }
                        add_node(my_thread_id,null,node_category,thing_popularity);
                    }
                }



                for (const [thing_id,node_details] of Object.entries(this.thread_diagnostics)) {
                    if(this_debug){
                        console.log("matter debug: map: thread_diagnostics:  thing_id,node_details: ", thing_id,node_details);
                    }
                    
                    const my_addresses = this.nodeExtAddrs[thing_id];

                    if(this_debug){
                        console.log("matter debug: map: thing_id and addresses: ", thing_id, my_addresses);
                    }
                    

                    let thing_title = thing_id;
                    let thing_description = '';
                    let thing_popularity = 45;
                    let my_thread_id = null;
                    let thread_id = null;
                    let node_category = 'Unspecified';

                    if(typeof node_details['RoutingRole'] == 'integer'){
                        node_category = routing_roles[node_details['RoutingRole']];
                    }

                    if(typeof thing_id_to_thread_id[thing_id] != 'undefined'){
                        my_thread_id = thing_id_to_thread_id[thing_id];
                        if(typeof all_neighbors[my_thread_id] != 'undefined'){
                            if(typeof all_neighbors[my_thread_id]['RoutingRole'] == 'undefined'){
                                console.log("saving RoutingRole to all_neighbors");
                                all_neighbors[my_thread_id]['RoutingRole'] = node_details['RoutingRole'];
                            }
                        }
                        add_node(my_thread_id,null,node_category);
                    }
                    else{
                        if(this_debug){
                            console.warn("matter debug: map: thing_id was not in thing_id_to_thread_id: ", thing_id, thing_id_to_thread_id);
                        }
                        //continue
                    }

                    //my_thread_id = '' + Object.values(node_details['NeighborTable'][0])[thread_id_index];
                    //my_thread_id = (BigInt(my_thread_id) >> 16n).toString();
                    if(this_debug){
                        console.log("my_thread_id: ", my_thread_id);
                    }
                    
                    
                    //const rloc16Raw = Object.values(node_details['NeighborTable'][0])[2];
                    //let my_rloc16 = rloc16Raw?.toString(16).toUpperCase().padStart(4, '0') || '?';
                    //console.log("my_rloc16: ", my_rloc16);

                    if(typeof node_details['NeighborTable'] != 'undefined'){
                        for(let nt = 0; nt < node_details['NeighborTable'].length; nt++){

                            const neighbor_node = node_details['NeighborTable'][nt];
                            if(this_debug){
                                //console.log("+link: neighbor_node: ", neighbor_node);
                            }
                            
                            let neighbor_thread_id = '' + Object.values(neighbor_node)[thread_id_index];
                            console.log("++ raw neighbor_thread_id: ", neighbor_thread_id);
                            //neighbor_thread_id = (BigInt(neighbor_thread_id) >> 16n).toString();
                            //console.log("++ neighbor_thread_id: ", neighbor_thread_id)

                            let neigbor_lqi = node_details['NeighborTable'][nt]['5'];
                            if(this_debug){
                                //console.log("matter debug: map: neigbor_lqi: ", neigbor_lqi);
                            }

                            const rloc16Raw = Object.values(node_details['NeighborTable'][0])[2];
                            //console.log("++ rloc16Raw: ", rloc16Raw);
                            let neighbor_fancy_rloc16 = rloc16Raw?.toString(16).toUpperCase().padStart(4, '0') || '?';
                            if(this_debug){
                                console.log("matter debug: map: ++ neighbor_fancy_rloc16: ", neighbor_fancy_rloc16);
                            }
                            
                            if(actual_controller_thread_id){
                                for(let mnt = 0; mnt < this.my_neighbortable.length; mnt++){
                                    if(this.my_neighbortable[mnt]['rloc16'] == neighbor_fancy_rloc16){
                                        if(this_debug){
                                            console.log("matter debug: map: found a neighbor that is connected to the main controller.   neighbor_fancy_rloc16: ", neighbor_fancy_rloc16);
                                        }
                                        add_node_link('' + actual_controller_thread_id, '' + neighbor_thread_id, this.my_neighbortable[mnt]['lqi']);
                                    }
                                }
                            }

                            if(neighbor_thread_id){
                                //add_node(neighbor_thread_id,null,neighbor_node_category);
                                add_node(neighbor_thread_id);
                            }
                            
                            if(my_thread_id && my_thread_id != neighbor_thread_id){
                                if(this_debug){
                                    //console.log("matter debug: map: linking neighbor with node for thread_id was in the thing_id_to_thread_id lookup:  my_thread_id,neighbor_thread_id: ", my_thread_id,neighbor_thread_id );
                                }
                                add_node_link('' + my_thread_id, '' + neighbor_thread_id, neigbor_lqi);
                            }
                            else{
                                if(this_debug){
                                    //console.log("matter debug: map: not linking neighbor.  my_thread_id,neighbor_thread_id: ", my_thread_id,neighbor_thread_id);
                                }
                            }
                        }
                    }
                }
            }
            catch(err){
                console.error("matter: caught error in generate_map: ", err);
            }
            
            if(this_debug){
                console.warn("\nmatter debug: map: GRAPH_CONFIG: \n", JSON.stringify(GRAPH_CONFIG,null,4));
            }
            

			const CATEGORIES = GRAPH_CONFIG.categories;
			const NODES_DATA = GRAPH_CONFIG.nodes;
			const LINKS_DATA = GRAPH_CONFIG.links;

			const container = document.getElementById('extension-matter-adapter-viz-graph-container');
			const tooltipEl = document.getElementById('extension-matter-adapter-viz-tooltip');
			let W, H;
			let showLabels = true;
			let showParticles = false;
			let selectedNode = null;
			let hiddenCategories = new Set();
			let searchTerm = '';

			// Build adjacency map
			function getAdjacency(nodes, links) {
			  const adj = {};
			  nodes.forEach(n => adj[n.id] = new Set());
			  links.forEach(l => {
			    const s = typeof l.source === 'object' ? l.source.id : l.source;
			    const t = typeof l.target === 'object' ? l.target.id : l.target;
			    if (adj[s]) adj[s].add(t);
			    if (adj[t]) adj[t].add(s);
			  });
			  return adj;
			}

			// Deep copy data for simulation
			function buildGraphData() {
			  let nodes = NODES_DATA.map(n => ({...n}));
			  let links = LINKS_DATA.map(l => ({...l}));

			  // Filter by hidden categories
			  if (hiddenCategories.size > 0) {
			    const visibleIds = new Set(nodes.filter(n => !hiddenCategories.has(n.category)).map(n => n.id));
			    nodes = nodes.filter(n => visibleIds.has(n.id));
			    links = links.filter(l => visibleIds.has(l.source) && visibleIds.has(l.target));
			  }

			  // Filter by search
			  if (searchTerm) {
			    const q = searchTerm.toLowerCase();
			    const matchIds = new Set(nodes.filter(n => n.id.toLowerCase().includes(q) || n.category.toLowerCase().includes(q)).map(n => n.id));
			    // Keep matched + their direct neighbors
			    const filtered = new Set(matchIds);
			    links.forEach(l => {
			      const s = typeof l.source === 'object' ? l.source.id : l.source;
			      const t = typeof l.target === 'object' ? l.target.id : l.target;
			      if (matchIds.has(s)) filtered.add(t);
			      if (matchIds.has(t)) filtered.add(s);
			    });
			    nodes = nodes.filter(n => filtered.has(n.id));
			    links = links.filter(l => {
			      const s = typeof l.source === 'object' ? l.source.id : l.source;
			      const t = typeof l.target === 'object' ? l.target.id : l.target;
			      return filtered.has(s) && filtered.has(t);
			    });
			  }

			  return { nodes, links };
			}

			// Node radius from popularity
			function nodeRadius(d) {
			  return 4 + (d.popularity / 100) * 16;
			}

			function getDimensions() {
			  const rect = container.getBoundingClientRect();
			  W = rect.width;
			  H = rect.height;
			}

			getDimensions();
            console.log("W: ", W);
            console.log("H: ", H);

            container.innerHTML = '';

			const svg = d3.select('#extension-matter-adapter-viz-graph-container')
			  .append('svg')
			  .attr('width', '100%')
			  .attr('height', '100%')
			  .attr('viewBox', `0 0 ${W} ${H}`);

            console.log("svg: ", svg);

			// Defs for glow filters and gradients
			const defs = svg.append('defs');

			// Glow filter
			const glowFilter = defs.append('filter')
			  .attr('id', 'glow')
			  .attr('x', '-50%').attr('y', '-50%')
			  .attr('width', '200%').attr('height', '200%');
			glowFilter.append('feGaussianBlur')
			  .attr('stdDeviation', '3')
			  .attr('result', 'coloredBlur');
			const glowMerge = glowFilter.append('feMerge');
			glowMerge.append('feMergeNode').attr('in', 'coloredBlur');
			glowMerge.append('feMergeNode').attr('in', 'SourceGraphic');

			// Create node gradients for each category
			Object.entries(CATEGORIES).forEach(([cat, info]) => {
			  const grad = defs.append('radialGradient')
			    .attr('id', `grad-${cat}`)
			    .attr('cx', '35%').attr('cy', '35%');
			  grad.append('stop').attr('offset', '0%').attr('stop-color', info.color).attr('stop-opacity', 0.9);
			  grad.append('stop').attr('offset', '100%').attr('stop-color', d3.color(info.color).darker(1.2)).attr('stop-opacity', 0.7);
			});

			// Main group for zoom/pan
			const g = svg.append('g').attr('class', 'extension-matter-adapter-viz-graph-group');

            //console.log("Main group for zoom/pan  g: ", g);

			// Layer groups
			const linkGroup = g.append('g').attr('class', 'extension-matter-adapter-viz-links');
			const particleGroup = g.append('g').attr('class', 'extension-matter-adapter-viz-particles');
			const nodeGroup = g.append('g').attr('class', 'extension-matter-adapter-viz-nodes');
			const labelGroup = g.append('g').attr('class', 'extension-matter-adapter-viz-labels');
			const selectionGroup = g.append('g').attr('class', 'extension-matter-adapter-viz-selection');

            // Zoom
			const zoom = d3.zoom()
			  .scaleExtent([0.3, 5])
			  .on('zoom', (event) => {
			    g.attr('transform', event.transform);
			  });

			svg.call(zoom);
            if(this_debug){
                console.log("matter debug: map: called zoom on svg");
            }

			// Zoom buttons
			document.getElementById('extension-matter-adapter-viz-btn-zoom-in').addEventListener('click', () => {
			  svg.transition().duration(400).call(zoom.scaleBy, 1.4);
			});
			document.getElementById('extension-matter-adapter-viz-btn-zoom-out').addEventListener('click', () => {
			  svg.transition().duration(400).call(zoom.scaleBy, 0.7);
			});
			document.getElementById('extension-matter-adapter-viz-btn-zoom-reset').addEventListener('click', centerView);

			function centerView() {
			  svg.transition().duration(600).call(
			    zoom.transform,
			    d3.zoomIdentity.translate(W / 2, H / 2).scale(0.85).translate(-W / 2, -H / 2)
			  );
			}


			//Simulation

			let simulation;
			let currentNodes = [];
			let currentLinks = [];
			let adjacency = {};
			let particles = [];
			let particleTimer;

			function initSimulation() {
                
			  const data = buildGraphData();
              if(this_debug){
                console.log("matter debug: map: in initSimulation.  data: ", data);
              }
			  currentNodes = data.nodes;
			  currentLinks = data.links;
			  adjacency = getAdjacency(currentNodes, currentLinks);

			  // Update stats
			  updateStats();

			  // Clear previous
			  linkGroup.selectAll('*').remove();
			  nodeGroup.selectAll('*').remove();
			  labelGroup.selectAll('*').remove();
			  selectionGroup.selectAll('*').remove();
			  particleGroup.selectAll('*').remove();

			  if (simulation) simulation.stop();

			  const forceStrength = parseFloat(document.getElementById('extension-matter-adapter-viz-force-strength').value);
			  const linkDist = parseFloat(document.getElementById('extension-matter-adapter-viz-link-distance').value);

			  simulation = d3.forceSimulation(currentNodes)
			    .force('link', d3.forceLink(currentLinks).id(d => d.id).distance(linkDist).strength(l => l.strength * 0.3))
			    .force('charge', d3.forceManyBody().strength(forceStrength).distanceMax(400))
			    .force('center', d3.forceCenter(W / 2, H / 2))
			    .force('collide', d3.forceCollide().radius(d => nodeRadius(d) + 4).strength(0.8))
			    .force('x', d3.forceX(W / 2).strength(0.03))
			    .force('y', d3.forceY(H / 2).strength(0.03))
			    .alphaDecay(0.02)
			    .velocityDecay(0.3);

			  // Links
			  const linkSel = linkGroup.selectAll('line')
			    .data(currentLinks)
			    .join('line')
			    .attr('class', 'extension-matter-adapter-viz-link-line')
			    .attr('stroke-width', d => 0.5 + d.strength * 2)
			    .attr('stroke-opacity', d => 0.1 + d.strength * 0.25);

			  // Nodes
			  const nodeSel = nodeGroup.selectAll('circle')
			    .data(currentNodes, d => d.id)
			    .join('circle')
			    .attr('class', 'extension-matter-adapter-viz-node-circle')
			    .attr('r', d => nodeRadius(d))
			    .attr('fill', d => `url(#grad-${d.category})`)
			    .attr('stroke', d => CATEGORIES[d.category].color)
			    .attr('stroke-width', 1.5)
			    .attr('stroke-opacity', 0.4)
			    .style('opacity', 0)
			    .transition()
			    .duration(600)
			    .delay((d, i) => i * 8)
			    .style('opacity', 1);

			  // Re-select without transition for event handling
			  const nodeSelStatic = nodeGroup.selectAll('circle');

			  // Labels
			  const labelSel = labelGroup.selectAll('text')
			    .data(currentNodes, d => d.id)
			    .join('text')
			    .attr('class', 'extension-matter-adapter-viz-node-label-text')
			    .attr('font-size', d => Math.max(8, Math.min(12, nodeRadius(d) * 0.8)))
			    .attr('dy', d => nodeRadius(d) + 14)
			    .text(d => d.title)
			    .style('display', showLabels ? 'block' : 'none')
			    .style('opacity', 0)
			    .transition()
			    .duration(600)
			    .delay((d, i) => i * 8)
			    .style('opacity', 1);

			  const labelSelStatic = labelGroup.selectAll('text');

			  // Drag
			  const drag = d3.drag()
			    .on('start', (event, d) => {
			      if (!event.active) simulation.alphaTarget(0.3).restart();
			      d.fx = d.x;
			      d.fy = d.y;
			    })
			    .on('drag', (event, d) => {
			      d.fx = event.x;
			      d.fy = event.y;
			    })
			    .on('end', (event, d) => {
			      if (!event.active) simulation.alphaTarget(0);
			      d.fx = null;
			      d.fy = null;
			    });

			  nodeSelStatic.call(drag);

			  // Hover
			  nodeSelStatic
			    .on('mouseenter', (event, d) => {
			      highlightConnected(d);
			      showTooltip(event, d);
			    })
			    .on('mousemove', (event) => {
			      moveTooltip(event);
			    })
			    .on('mouseleave', () => {
			      unhighlight();
			      hideTooltip();
			    })
			    .on('click', (event, d) => {
			      event.stopPropagation();
			      selectNode(d);
			    });

			  svg.on('click', () => {
			    deselectNode();
			  });

			  // Tick
			  simulation.on('tick', () => {
			    linkSel
			      .attr('x1', d => d.source.x)
			      .attr('y1', d => d.source.y)
			      .attr('x2', d => d.target.x)
			      .attr('y2', d => d.target.y);

			    nodeSelStatic
			      .attr('cx', d => d.x)
			      .attr('cy', d => d.y);

			    labelSelStatic
			      .attr('x', d => d.x)
			      .attr('y', d => d.y);

			    // Selection ring
			    if (selectedNode) {
			      selectionGroup.selectAll('circle')
			        .attr('cx', selectedNode.x)
			        .attr('cy', selectedNode.y);
			    }
			  });

			  // Initialize particles
			  //initParticles();
			}

            
            // Highlight
			function highlightConnected(d) {
			  const connectedIds = adjacency[d.id] || new Set();

			  nodeGroup.selectAll('circle')
			    .transition().duration(200)
			    .style('opacity', n => (n.id === d.id || connectedIds.has(n.id)) ? 1 : 0.1)
			    .attr('filter', n => n.id === d.id ? 'url(#glow)' : null);

			  linkGroup.selectAll('line')
			    .transition().duration(200)
			    .attr('stroke-opacity', l => {
			      const sId = l.source.id || l.source;
			      const tId = l.target.id || l.target;
			      return (sId === d.id || tId === d.id) ? 0.6 + l.strength * 0.4 : 0.03;
			    })
			    .attr('stroke', l => {
			      const sId = l.source.id || l.source;
			      const tId = l.target.id || l.target;
			      return (sId === d.id || tId === d.id) ? CATEGORIES[d.category].color : 'var(--extension-matter-adapter-viz-border)';
			    });

			  labelGroup.selectAll('text')
			    .transition().duration(200)
			    .style('opacity', n => (n.id === d.id || connectedIds.has(n.id)) ? 1 : 0.05);
			}

			function unhighlight() {
			  nodeGroup.selectAll('circle')
			    .transition().duration(300)
			    .style('opacity', 1)
			    .attr('filter', null);

			  linkGroup.selectAll('line')
			    .transition().duration(300)
			    .attr('stroke-opacity', d => 0.1 + d.strength * 0.25)
			    .attr('stroke', 'var(--extension-matter-adapter-viz-border)');

			  labelGroup.selectAll('text')
			    .transition().duration(300)
			    .style('opacity', 1);
			}

            // Selection
			function selectNode(d) {
			  selectedNode = d;

			  // Selection ring
			  selectionGroup.selectAll('*').remove();
			  selectionGroup.append('circle')
			    .attr('class', 'extension-matter-adapter-viz-selection-ring animate')
			    .attr('cx', d.x)
			    .attr('cy', d.y)
			    .attr('r', nodeRadius(d) + 6)
			    .attr('stroke', CATEGORIES[d.category].color)
			    .style('opacity', 0)
			    .transition().duration(300)
			    .style('opacity', 1);

			  // Pulse effect on node
			  nodeGroup.selectAll('circle')
			    .filter(n => n.id === d.id)
			    .transition().duration(200)
			    .attr('r', nodeRadius(d) + 3)
			    .transition().duration(200)
			    .attr('r', nodeRadius(d));

			  updateNodeDetail(d);
			  announceNode(d);
			}

			function deselectNode() {
			  selectedNode = null;
			  selectionGroup.selectAll('*').remove();
			  clearNodeDetail();
			}

			// NODE DETAIL PANEL
			function updateNodeDetail(d) {
			  const connectedIds = adjacency[d.id] || new Set();
			  const cat = CATEGORIES[d.category];
			  const detailEl = document.getElementById('extension-matter-adapter-viz-node-detail-content');
			  const badge = document.getElementById('extension-matter-adapter-viz-detail-badge');
			  badge.textContent = d.category;
			  badge.style.color = cat.color;

			  const connectedArr = [...connectedIds];

			  detailEl.innerHTML = `
			    <div class="extension-matter-adapter-viz-node-detail">
			      <div class="extension-matter-adapter-viz-node-detail-name" style="color:${cat.color}">${d.id}</div>
			      <div class="extension-matter-adapter-viz-node-detail-category" style="background:${cat.dim};color:${cat.color};border:1px solid ${cat.color}30">${d.category}</div>
			      <div class="extension-matter-adapter-viz-node-detail-desc">${d.desc}</div>
			      <div class="extension-matter-adapter-viz-node-detail-stats">
			        <div class="extension-matter-adapter-viz-node-detail-stat">
			          <div class="extension-matter-adapter-viz-node-detail-stat-val" style="color:${cat.color}">${connectedArr.length}</div>
			          <div class="extension-matter-adapter-viz-node-detail-stat-label">Connections</div>
			        </div>
			        <div class="extension-matter-adapter-viz-node-detail-stat">
			          <div class="extension-matter-adapter-viz-node-detail-stat-val" style="color:${cat.color}">${d.popularity}</div>
			          <div class="extension-matter-adapter-viz-node-detail-stat-label">Popularity</div>
			        </div>
			      </div>
			      <div class="extension-matter-adapter-viz-connected-list">
			        ${connectedArr.map(id => `<button class="extension-matter-adapter-viz-connected-tag" data-node-id="${id}">${id}</button>`).join('')}
			      </div>
			    </div>
			  `;

			  // Clickable connected tags
			  detailEl.querySelectorAll('.connected-tag').forEach(btn => {
			    btn.addEventListener('click', () => {
			      const targetId = btn.dataset.nodeId;
			      const targetNode = currentNodes.find(n => n.id === targetId);
			      if (targetNode) selectNode(targetNode);
			    });
			  });
			}

			function clearNodeDetail() {
			  document.getElementById('extension-matter-adapter-viz-detail-badge').textContent = '';
			  document.getElementById('extension-matter-adapter-viz-node-detail-content').innerHTML = '<div class="extension-matter-adapter-viz-node-detail-empty">Click a node to see details</div>';
			}


			// Tooltip

			function showTooltip(event, d) {
			  const cat = CATEGORIES[d.category];
			  const connCount = (adjacency[d.id] || new Set()).size;
			  document.getElementById('extension-matter-adapter-viz-tooltip-name-text').textContent = d.id;
			  document.getElementById('extension-matter-adapter-viz-tooltip-category').textContent = d.category;
			  document.getElementById('extension-matter-adapter-viz-tooltip-connections').textContent = connCount;
			  document.getElementById('extension-matter-adapter-viz-tooltip-color').style.background = cat.color;
			  tooltipEl.classList.add('visible');
			  moveTooltip(event);
			}

			function moveTooltip(event) {
			  const pad = 16;
			  let x = event.clientX + pad;
			  let y = event.clientY + pad;
			  const tw = tooltipEl.offsetWidth;
			  const th = tooltipEl.offsetHeight;
			  if (x + tw > window.innerWidth - pad) x = event.clientX - tw - pad;
			  if (y + th > window.innerHeight - pad) y = event.clientY - th - pad;
			  tooltipEl.style.left = x + 'px';
			  tooltipEl.style.top = y + 'px';
			}

			function hideTooltip() {
			  tooltipEl.classList.remove('visible');
			}

			

            // Stats

			function updateStats() {
			  document.getElementById('extension-matter-adapter-viz-stat-nodes').textContent = currentNodes.length;
			  document.getElementById('extension-matter-adapter-viz-stat-edges').textContent = currentLinks.length;
			  document.getElementById('extension-matter-adapter-viz-stat-clusters').textContent =
			    new Set(currentNodes.map(n => n.category)).size;

			  const totalDegree = currentNodes.reduce((sum, n) => {
			    return sum + (adjacency[n.id] ? adjacency[n.id].size : 0);
			  }, 0);
			  const avgDeg = currentNodes.length > 0 ? (totalDegree / currentNodes.length).toFixed(1) : '0';
			  document.getElementById('extension-matter-adapter-viz-stat-degree').textContent = avgDeg;
			}

			
            // Legend

			function renderLegend() {
              if(this_debug){
                console.log("matter debug: map: in renderLegend");
              }
			  const legendList = document.getElementById('extension-matter-adapter-viz-legend-list');
			  legendList.innerHTML = '';

			  Object.entries(CATEGORIES).forEach(([cat, info]) => {
			    const count = NODES_DATA.filter(n => n.category === cat).length;
			    const btn = document.createElement('button');
			    btn.className = 'extension-matter-adapter-viz-legend-toggle' + (hiddenCategories.has(cat) ? ' inactive' : '');
			    btn.innerHTML = `<span class="extension-matter-adapter-viz-swatch" style="background:${info.color}"></span>${cat}<span class="extension-matter-adapter-viz-count">${count}</span>`;
			    btn.addEventListener('click', () => {
			      if (hiddenCategories.has(cat)) {
			        hiddenCategories.delete(cat);
			      } else {
			        hiddenCategories.add(cat);
			      }
			      btn.classList.toggle('inactive');
			      initSimulation();
			    });
			    legendList.appendChild(btn);
			  });

			  document.getElementById('extension-matter-adapter-viz-category-count').textContent = `${Object.keys(CATEGORIES).length} total`;
			}

			
            // Search

			let searchDebounce;
			document.getElementById('extension-matter-adapter-viz-search-input').addEventListener('input', (e) => {
			  clearTimeout(searchDebounce);
			  searchDebounce = setTimeout(() => {
			    searchTerm = e.target.value.trim();
			    initSimulation();
			  }, 250);
			});

			
            // Toolbar toggles

			document.getElementById('extension-matter-adapter-viz-btn-toggle-labels').addEventListener('click', function () {
			  showLabels = !showLabels;
			  this.classList.toggle('active', showLabels);
			  labelGroup.selectAll('text')
			    .transition().duration(300)
			    .style('display', showLabels ? 'block' : 'none')
			    .style('opacity', showLabels ? 1 : 0);
			});

            

			// Layout controls

			document.getElementById('extension-matter-adapter-viz-force-strength').addEventListener('input', function () {
			  document.getElementById('extension-matter-adapter-viz-force-val').textContent = this.value;
			  if (simulation) {
			    simulation.force('charge').strength(parseFloat(this.value));
			    simulation.alpha(0.5).restart();
			  }
			});

			document.getElementById('extension-matter-adapter-viz-link-distance').addEventListener('input', function () {
			  document.getElementById('extension-matter-adapter-viz-distance-val').textContent = this.value;
			  if (simulation) {
			    simulation.force('link').distance(parseFloat(this.value));
			    simulation.alpha(0.5).restart();
			  }
			});

			document.getElementById('extension-matter-adapter-viz-btn-restart').addEventListener('click', () => {
			  initSimulation();
			});

			document.getElementById('extension-matter-adapter-viz-btn-center').addEventListener('click', centerView);

			
            // ACCESSIBILITY
			function announceNode(d) {
			  const announcer = document.getElementById('extension-matter-adapter-viz-graph-announcer');
			  const connCount = (adjacency[d.id] || new Set()).size;
			  announcer.textContent = `Selected ${d.id}, ${d.category}, ${connCount} connections`;
			}

			// RESIZE
			let resizeTimeout;
			window.addEventListener('resize', () => {
                console.log("matter map viz: window resized");
			  clearTimeout(resizeTimeout);
			  resizeTimeout = setTimeout(() => {
			    getDimensions();
			    svg.attr('viewBox', `0 0 ${W} ${H}`);
			    if (simulation) {
			      simulation.force('center', d3.forceCenter(W / 2, H / 2));
			      simulation.force('x', d3.forceX(W / 2).strength(0.03));
			      simulation.force('y', d3.forceY(H / 2).strength(0.03));
			      simulation.alpha(0.3).restart();
			    }
			  }, 200);
			});


			// INIT
            //console.log("calling renderLegend");
			renderLegend();
            //console.log("calling initSimulation");
			initSimulation();
            //console.log("calling centerView");
			centerView();


			// THEME HANDLING
			function onThemeChange(theme) {
			  const style = getComputedStyle(document.documentElement);
			  const border = style.getPropertyValue('--border').trim();

			  // Reset any inline stroke on links back to CSS var
			  linkGroup.selectAll('line')
			    .attr('stroke', null);

			  // If a node was highlighted, clear highlight state so colors reset via CSS
			  unhighlight();
			}

			// Theme toggle
            /*
			const themeToggle = document.getElementById('extension-matter-adapter-viz-theme-toggle');
			themeToggle.addEventListener('click', () => {
			  const current = document.documentElement.getAttribute('extension-matter-adapter-viz-data-theme');
			  const next = current === 'dark' ? 'light' : 'dark';
			  document.documentElement.setAttribute('extension-matter-adapter-viz-data-theme', next);
			  localStorage.setItem('theme', next);
			  onThemeChange(next);
			});
            */
		}
		
		
		
		
    
    }

	new MatterAdapter();
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
})();


