variable "aws_region" {
	type    = string
	default = "us-east-1"
}

variable "instance_type" {
	type        = string
	default     = "t3.micro"
	description = "Verify free-plan eligibility for this exact region and account"
}

variable "public_ip_cidr" {
	type        = string
	description = "Your public IPv4 in CIDR form, for example 203.0.113.10/32"
}

variable "ssh_public_key" {
	type        = string
	description = "Public key content for the EC2 key pair"
}

variable "root_volume_gb" {
	type    = number
	default = 30
}

variable "project_name" {
	type    = string
	default = "ecommerce-devops"
}
