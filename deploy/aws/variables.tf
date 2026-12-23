variable "region" {
  description = "AWS region. The costs in README.md are for us-east-1."
  type        = string
  default     = "us-east-1"
}

variable "name" {
  description = "Prefix of every name, and the value of the `project` tag."
  type        = string
  default     = "charge-service"
}

variable "instance_type" {
  description = "An ARM machine: the image and the Compose binary that boot.sh.tftpl installs are ARM."
  type        = string
  default     = "t4g.small" # 2 GB; t4g.medium has 4

  validation {
    condition     = startswith(var.instance_type, "t4g.")
    error_message = "Use a t4g type: the start script and the images are for ARM."
  }
}

variable "disk_gb" {
  description = "The machine's only disk: system, images, PostgreSQL and Kafka."
  type        = number
  default     = 30
}
